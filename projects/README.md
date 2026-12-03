# Your books

loreDNA saves each book as a separate JSON file in this folder. These contain the manuscript, bible articles, and templates, in the same format as a project backup.

Use the book selector in the upper-left corner to switch books, create a new book, or import a JSON backup as a separate book. The original browser-saved project is imported automatically the first time the library opens; its old browser copy is left intact.

You can also put existing loreDNA backups here while the app is closed, then reload. Use unique filenames containing only letters, numbers, hyphens, or underscores, followed by `.json`. Book titles come from the JSON contents, not filenames. Invalid files stay untouched and are reported in the app.

All files in this folder except this README are ignored by source control. A fresh checkout includes only the original fictional demo in the application source; it creates a local demo book on first launch. Copy this folder somewhere safe for backups. Run the app with `npm run dev` or `npm run preview` so its local file service is available; a static-only file host cannot save these files.
