# Photo Booth (GOODBYE 2026, HELLO 2027)

An iPad four-cut photo web app. Start → 4 automatic shots, 3 seconds apart → done image (2 seconds) → choose a frame (auto-completes with the selected frame after 30 seconds) → Done → finished image + QR code → scan the QR code on a phone to save the image.

```
iPad (GitHub Pages) ──POST image──▶ Apps Script ──▶ Google Drive folder
Phone (view.html)  ──GET ?id=──────▶ Apps Script ──▶ return image
```

## Files

| Path | Role |
|---|---|
| `index.html`, `css/style.css`, `js/app.js` | iPad app |
| `view.html` | Save page for phones (where the QR code leads) |
| `js/config.js` | Apps Script URL, shooting interval, frame slot coordinates |
| `assets/frame_1~4.png` | Frames (2080×3048, slots are transparent, frame_1 is the default) |
| `assets/done.png` | Image shown when shooting finishes |
| `apps-script/Code.gs` | Backend (Drive storage/lookup) |

## Deployment

### 1. Drive folder
1. Create a folder in Google Drive with your Enuma account (e.g. `Photo Booth 2026`).
2. Copy the folder ID from the URL (`drive.google.com/drive/folders/<this part>`).
3. The folder **does not need link sharing**. Images are served only through the Apps Script.

### 2. Apps Script
1. Go to https://script.google.com → New project.
2. Paste in the contents of `apps-script/Code.gs`, and put the folder ID from step 1 in `FOLDER_ID`.
3. Select the `authorize` function in the editor → **Run** → approve the permissions.
4. **Deploy → New deployment → Type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Put the `https://script.google.com/macros/s/…/exec` URL you get into `APPS_SCRIPT_URL` in `js/config.js`.

> ⚠️ If "Anyone" isn't among the options, Enuma's Workspace policy is blocking anonymous access. Visitors' phones then can't open the photos without signing in, so ask the admin to allow it or deploy the script from another account.
>
> If you change the code, update the existing deployment via **Deploy → Manage deployments → Edit (pencil) → Version: New version**, and the URL stays the same.

### 3. GitHub Pages
1. Push this folder to a GitHub repository.
2. Repository **Settings → Pages → Source: Deploy from a branch → `main` / root**.
3. Open `https://<user>.github.io/<repo>/` on the iPad.

### 4. iPad setup
- Safari → Share → **Add to Home Screen**, so it runs as a full-screen app.
- Allow camera permission on first launch.
- Settings → Accessibility → **Guided Access** to keep people from leaving the app.
- Settings → Display & Brightness → Auto-Lock **Never**.

## Settings (`js/config.js`)
- `SHOT_INTERVAL_SEC`: countdown per shot (default 3 seconds)
- `FRAMES`: list of frames (shown in order, the first is the default)
- `SELECT_TIMEOUT_SEC`: frame selection time limit. When it runs out, it completes automatically with the selected frame (frame_1 if none was picked) (default 30 seconds)
- `RESULT_TIMEOUT_SEC`: how long the result screen shows before returning to start (default 60 seconds)
- Neither timer is extended by touching the screen.
- `SLOTS`: photo positions in the frame. Re-measure these if the frame image changes.

If `APPS_SCRIPT_URL` isn't set, the app runs in **demo mode** without uploading.

## Notes
- Photos are saved **mirrored**, the same as the live view. Text in the background comes out reversed.
- File IDs are long random strings, so they can't be guessed, and `doGet` only returns files inside the set folder.
