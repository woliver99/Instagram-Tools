# Instagram Tools

A modular userscript for managing Instagram followers and bulk-removing likes/comments.

## Features

- **Relation Manager** (`/instagram-tools`): Scans following/followers, highlights non-followers and mutuals, manages a whitelist, and supports batch unfollowing.
- **Interaction Cleaner** (`/your_activity/interactions/likes` & `/comments`): Bulk-removes likes and comments with configurable speed profiles (`human`, `stealth`, `speed`, `machine`), action limits, and rate-limit cooldowns.

## Build

Requires Node.js (or Nix via the included [shell.nix](shell.nix)):

```bash
nix-shell --run "npm install"
nix-shell --run "npm run build"
```

Install the generated `dist/instagram-tools.user.js` in [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.top/).

## Usage

Open [instagram.com](https://www.instagram.com/) and click the **Instagram Tools** button in the bottom-right corner to launch either tool.

## Credits

Refactored and expanded from **[UnLikeIt](https://github.com/vigneshrapaka/unlikeit)** by [vigneshrapaka](https://github.com/vigneshrapaka).

## License & Disclaimer

For personal, educational, non-commercial use only — see [LICENSE](LICENSE). Automating Instagram may violate their Terms of Service; use at your own risk.
