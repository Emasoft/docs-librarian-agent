function convertToJsonApiUrl(webUrl) {
  try {
    if (webUrl.endsWith("/")) {
      webUrl = webUrl.slice(0, -1);
    }
    const urlObj = new URL(webUrl);
    if (urlObj.hostname !== "developer.apple.com") {
      return null;
    }
    const designJsonUrl = convertToDesignJsonApiUrl(webUrl);
    if (designJsonUrl) {
      return designJsonUrl;
    }
    let path = urlObj.pathname;
    if (path.endsWith("/")) {
      path = path.slice(0, -1);
    }
    if (path.includes("/documentation/")) {
      path = path.replace("/documentation/", "");
      return `https://developer.apple.com/tutorials/data/documentation/${path}.json`;
    }
    if (path.includes("/tutorials/")) {
      return `https://developer.apple.com/tutorials/data${path}.json`;
    }
    return webUrl;
  } catch {
    return null;
  }
}
function convertToDesignJsonApiUrl(webUrl) {
  try {
    const urlObj = new URL(webUrl);
    if (urlObj.hostname !== "developer.apple.com") {
      return null;
    }
    let path = urlObj.pathname;
    if (path.endsWith("/")) {
      path = path.slice(0, -1);
    }
    if (path !== "/design/human-interface-guidelines" && !path.startsWith("/design/human-interface-guidelines/")) {
      return null;
    }
    const designPath = path.replace("/design/", "");
    return `https://developer.apple.com/tutorials/data/design/${designPath}.json`;
  } catch {
    return null;
  }
}
function isValidAppleDeveloperUrl(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname === "developer.apple.com";
  } catch {
    return false;
  }
}
function isAppleDesignUrl(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname === "developer.apple.com" && (urlObj.pathname === "/design" || urlObj.pathname.startsWith("/design/"));
  } catch {
    return false;
  }
}
function extractApiNameFromUrl(url) {
  try {
    return new URL(url).pathname.split("/").pop() || "Unknown API";
  } catch {
    return "Unknown API";
  }
}
export {
  convertToDesignJsonApiUrl,
  convertToJsonApiUrl,
  extractApiNameFromUrl,
  isAppleDesignUrl,
  isValidAppleDeveloperUrl
};
