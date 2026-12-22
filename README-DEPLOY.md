# Deploying Smart Water & Technologies

There are two ways to run this project.

## 1. Demo (what Lovable publishes)

Everything runs in the visitor's browser with sample data. Nothing is saved on a server. Used for design review and client demos. Nothing to configure.

## 2. Live system on your cPanel hosting (MySQL + uploads on your own server)

All records are saved in a MySQL database on your hosting and all images and files in a folder on the same hosting. No third-party database or storage.

Follow **docs/10-CPANEL-DEPLOY.md** (create the database, create the Node.js app, upload `smart-water-cpanel.zip`, open the site). In short:

```bash
npm install
npm run build:cpanel      # creates smart-water-cpanel.zip
```

The same zip can be downloaded from GitHub: Actions > Build cPanel release.
