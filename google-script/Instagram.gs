/**
 * Lists the newest Instagram posts for the website, using Meta's Instagram API
 * with Unified Login.
 *
 * Needs a script property named INSTAGRAM_TOKEN. See README.md in this folder.
 * Never put the token in the code: this repository is public.
 */

const INSTAGRAM = {
  API: "https://graph.facebook.com/v27.0/",
  POSTS: 4,
  // New posts reach the website within this many seconds.
  CACHE_SECONDS: 600
};

function listInstagramPosts() {
  const cache = CacheService.getScriptCache();
  const saved = cache.get("instagramPosts");
  if (saved) return JSON.parse(saved);

  const account = callInstagram("me/assigned_instagram_accounts", { fields: "id" }).data[0];
  if (!account) throw new Error("INSTAGRAM_TOKEN has no Instagram account assigned to it");

  const posts = callInstagram(account.id + "/media", {
    fields: "media_type,media_url,thumbnail_url,permalink,timestamp,"
      + "children{media_type,media_url,thumbnail_url}",
    limit: INSTAGRAM.POSTS * 3
  }).data
    .map((post) => ({ image: coverImage(post), link: post.permalink, date: post.timestamp }))
    .filter((post) => post.image && post.link)
    .slice(0, INSTAGRAM.POSTS);

  cache.put("instagramPosts", JSON.stringify(posts), INSTAGRAM.CACHE_SECONDS);
  return posts;
}

/** Albums use their first item. Videos have a separate cover picture. */
function coverImage(post) {
  const item = post.children ? post.children.data[0] : post;
  return item.media_type === "VIDEO" ? item.thumbnail_url : item.media_url;
}

function callInstagram(path, parameters) {
  const token = PropertiesService.getScriptProperties().getProperty("INSTAGRAM_TOKEN");
  if (!token) throw new Error("The INSTAGRAM_TOKEN script property is not set");

  const query = Object.entries(parameters)
    .map(([key, value]) => key + "=" + encodeURIComponent(value))
    .join("&");
  const response = UrlFetchApp.fetch(INSTAGRAM.API + path + "?" + query, {
    headers: { Authorization: "Bearer " + token },
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error("Instagram " + path + " failed: " + response.getContentText());
  }
  return JSON.parse(response.getContentText());
}
