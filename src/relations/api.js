import { CONFIG, getCookie, sleep } from "../shared/utils.js";

const PAGE_SIZE = 50;
const SHOW_MANY_BATCH_SIZE = 50;
const MAX_RETRIES = 3;

function createRankToken() {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function buildHeaders(extra = {}) {
  return {
    "x-csrftoken": getCookie("csrftoken"),
    "x-ig-app-id": CONFIG.igAppId,
    "x-asbd-id": CONFIG.igAsbdId,
    "x-requested-with": "XMLHttpRequest",
    ...extra,
  };
}

function getRetryDelayMs(response, attempt) {
  if (response?.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    const seconds = retryAfter ? Number(retryAfter) : NaN;
    if (Number.isFinite(seconds) && seconds > 0) {
      return seconds * 1000;
    }
    return 15000 * Math.pow(2, attempt - 1);
  }
  return 2000 * Math.pow(2, attempt - 1);
}

async function fetchPageWithRetry(url, type, onProgress, currentCount) {
  let lastErrorReason = null;

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    let response;
    try {
      response = await fetch(url, { headers: buildHeaders() });
    } catch (err) {
      lastErrorReason = `Network error while fetching ${type}: ${err.message || err}`;
      if (attempt <= MAX_RETRIES) {
        const delayMs = getRetryDelayMs(null, attempt);
        console.warn(
          `${CONFIG.logPrefix} ${lastErrorReason}. Retrying in ${Math.round(delayMs / 1000)}s (${attempt}/${MAX_RETRIES})...`,
        );
        if (onProgress) {
          onProgress(
            currentCount,
            `Network error on ${type}, retrying in ${Math.round(delayMs / 1000)}s (${attempt}/${MAX_RETRIES})...`,
          );
        }
        await sleep(delayMs);
        continue;
      }
      return { ok: false, errorReason: lastErrorReason };
    }

    if (response.ok) {
      return { ok: true, response };
    }

    const isRetryable = response.status === 429 || response.status >= 500;
    lastErrorReason =
      response.status === 429
        ? `Rate limited (HTTP 429) while fetching ${type}`
        : `HTTP ${response.status} while fetching ${type}`;

    if (isRetryable && attempt <= MAX_RETRIES) {
      const delayMs = getRetryDelayMs(response, attempt);
      console.warn(
        `${CONFIG.logPrefix} ${lastErrorReason}. Retrying in ${Math.round(delayMs / 1000)}s (${attempt}/${MAX_RETRIES})...`,
      );
      if (onProgress) {
        onProgress(
          currentCount,
          `${lastErrorReason}, retrying in ${Math.round(delayMs / 1000)}s (${attempt}/${MAX_RETRIES})...`,
        );
      }
      await sleep(delayMs);
      continue;
    }

    console.error(`${CONFIG.logPrefix} ${lastErrorReason}`);
    return { ok: false, errorReason: lastErrorReason };
  }

  return { ok: false, errorReason: lastErrorReason || `Failed to fetch ${type}` };
}

export async function fetchList(id, type, onProgress, options = {}) {
  const { order = type === "following" ? "date_followed_latest" : null } =
    options;
  const rankToken = createRankToken();
  const users = [];
  const seenIds = new Set();
  let maxId = null;
  let rawCount = 0;
  let duplicateCount = 0;
  let truncated = false;
  let errorReason = null;

  while (true) {
    const url = new URL(
      `https://www.instagram.com/api/v1/friendships/${id}/${type}/`,
    );
    url.searchParams.set("count", PAGE_SIZE.toString());
    url.searchParams.set("rank_token", rankToken);
    if (type === "followers") {
      url.searchParams.set("search_surface", "follow_list_page");
    }
    if (order) {
      url.searchParams.set("order", order);
    }
    if (maxId) {
      url.searchParams.set("max_id", maxId);
    }

    const pageResult = await fetchPageWithRetry(
      url.toString(),
      type,
      onProgress,
      users.length,
    );
    if (!pageResult.ok) {
      truncated = true;
      errorReason = pageResult.errorReason;
      break;
    }

    let json;
    try {
      json = await pageResult.response.json();
    } catch (err) {
      truncated = true;
      errorReason = `Invalid JSON response for ${type}: ${err.message || err}`;
      console.error(`${CONFIG.logPrefix} ${errorReason}`);
      break;
    }

    if (json.status !== "ok" || !Array.isArray(json.users)) {
      truncated = true;
      errorReason = `Unexpected response structure for ${type}`;
      console.error(`${CONFIG.logPrefix} ${errorReason}:`, json);
      break;
    }

    for (const u of json.users) {
      rawCount++;
      const uid = String(u.id || u.pk || u.pk_id);
      if (seenIds.has(uid)) {
        duplicateCount++;
      } else {
        seenIds.add(uid);
        users.push({
          id: uid,
          username: u.username,
          full_name: u.full_name || "",
          profile_pic_url: u.profile_pic_url || "",
          is_private: Boolean(u.is_private),
          is_verified: Boolean(u.is_verified),
        });
      }
    }

    if (onProgress) onProgress(users.length, "");

    if (json.next_max_id) {
      maxId = json.next_max_id;
      await sleep(Math.random() * 400 + 400);
    } else {
      break;
    }
  }

  return { users, truncated, errorReason, rawCount, duplicateCount };
}

export async function fetchFollowingComplete(id, onProgress) {
  const pass1 = await fetchList(id, "following", onProgress, {
    order: "date_followed_latest",
  });

  if (pass1.truncated || pass1.duplicateCount === 0) {
    return {
      ...pass1,
      passes: 1,
      recoveredBySecondPass: 0,
    };
  }

  if (onProgress) {
    onProgress(
      pass1.users.length,
      `Detected ${pass1.duplicateCount} duplicates in following list; running verification pass...`,
    );
  }
  await sleep(1000);

  const merged = new Map(pass1.users.map((u) => [u.id, u]));
  const pass2 = await fetchList(
    id,
    "following",
    (count, statusNote) => {
      if (onProgress) {
        onProgress(
          Math.max(merged.size, count),
          statusNote || "Verifying following list (reverse order)...",
        );
      }
    },
    { order: "date_followed_earliest" },
  );

  let recoveredBySecondPass = 0;
  for (const u of pass2.users) {
    if (!merged.has(u.id)) {
      merged.set(u.id, u);
      recoveredBySecondPass++;
    }
  }

  return {
    users: Array.from(merged.values()),
    truncated: pass1.truncated || pass2.truncated,
    errorReason: pass1.errorReason || pass2.errorReason,
    rawCount: pass1.rawCount + pass2.rawCount,
    duplicateCount: pass1.duplicateCount,
    secondPassDuplicates: pass2.duplicateCount,
    passes: 2,
    recoveredBySecondPass,
  };
}

export async function fetchExpectedCounts(id) {
  try {
    const res = await fetch(
      `https://www.instagram.com/api/v1/users/${id}/info/`,
      { headers: buildHeaders() },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const user = json?.user;
    if (!user) return null;
    const followerCount = Number(user.follower_count);
    const followingCount = Number(user.following_count);
    if (!Number.isFinite(followerCount) || !Number.isFinite(followingCount)) {
      return null;
    }
    return { followerCount, followingCount };
  } catch (err) {
    console.warn(`${CONFIG.logPrefix} Could not fetch expected counts:`, err);
    return null;
  }
}

export async function checkFriendshipStatuses(userIds, onProgress) {
  const result = new Map();
  const ids = Array.from(new Set(userIds.filter(Boolean).map(String)));

  for (let i = 0; i < ids.length; i += SHOW_MANY_BATCH_SIZE) {
    const batch = ids.slice(i, i + SHOW_MANY_BATCH_SIZE);
    const body = new URLSearchParams({ user_ids: batch.join(",") });
    try {
      const res = await fetch(
        "https://www.instagram.com/api/v1/friendships/show_many/",
        {
          method: "POST",
          headers: buildHeaders({
            "content-type": "application/x-www-form-urlencoded",
          }),
          body: body.toString(),
        },
      );
      if (!res.ok) {
        console.warn(
          `${CONFIG.logPrefix} show_many check failed with HTTP ${res.status}`,
        );
        break;
      }
      const json = await res.json();
      const map = json?.friendship_statuses;
      if (map && typeof map === "object") {
        for (const [uid, status] of Object.entries(map)) {
          result.set(String(uid), Boolean(status?.following));
        }
      }
    } catch (err) {
      console.warn(`${CONFIG.logPrefix} show_many check error:`, err);
      break;
    }

    if (onProgress) {
      onProgress(Math.min(i + batch.length, ids.length), ids.length);
    }

    if (i + SHOW_MANY_BATCH_SIZE < ids.length) {
      await sleep(Math.random() * 300 + 300);
    }
  }

  return result;
}

export async function unfollowUser(id) {
  const headers = buildHeaders({
    "content-type": "application/x-www-form-urlencoded",
  });
  try {
    let res = await fetch(
      `https://www.instagram.com/api/v1/friendships/destroy/${id}/`,
      {
        method: "POST",
        headers,
      },
    );
    if (res.ok) return true;
    res = await fetch(`https://www.instagram.com/web/friendships/${id}/unfollow/`, {
      method: "POST",
      headers,
    });
    return res.ok;
  } catch (err) {
    console.error(`${CONFIG.logPrefix} Error unfollowing user ${id}:`, err);
    return false;
  }
}
