function liveIndexPageToJevRow(page) {
  const row = { title: page.title, url: page.url };
  if (page.summary) {
    row.summary = page.summary;
  }
  const topics = page.topicPaths.join(" | ");
  if (topics) {
    row.topics = topics;
  }
  return row;
}
export {
  liveIndexPageToJevRow
};
