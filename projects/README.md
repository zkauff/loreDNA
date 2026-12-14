# Importing JSON books

loreDNA stores books in MariaDB. Earlier versions saved each book as a JSON file in this folder, and it is still the default source for:

```sh
npm run db:import
```

The command copies each `.json` book here, earlier versions in `.history/`, and templates for all your books in `.user-templates.json`, into the database. It leaves the files unchanged and never replaces a book already in the database. Pass a folder to import from somewhere else: `npm run db:import -- <folder>`.

Use unique filenames containing only letters, numbers, hyphens, or underscores, followed by `.json`. The filename becomes the book's ID; its title comes from the JSON contents. Files that cannot be imported are reported.

Changes to these files after importing do not affect the app. To back up the database as JSON, run `npm run db:export`. All files in this folder except this README are ignored by source control.
