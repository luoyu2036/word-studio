"use strict";

// Keep old bookmarks for a specific practice or lesson working.
const link = document.querySelector("main a");
if (/^#(spell|reader|task-\d{4}-\d{2}-\d{2})$/.test(location.hash)) link.hash = location.hash;
location.replace(link.href);
