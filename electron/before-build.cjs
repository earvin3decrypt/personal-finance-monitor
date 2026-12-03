/**
 * Skip electron-builder's npm dependency tree collection and native rebuild.
 *
 * This app packs only the Electron shell (see electron-builder.yml `files`);
 * Next.js standalone + better-sqlite3 are injected by scripts/build-electron.sh.
 * Returning false also avoids electron-builder 26.x failing on
 * `npm list --json --long` ("No JSON content found in output").
 */
module.exports = async function beforeBuild() {
  return false;
};
