const BROWSER_HEADERS = {
  chrome: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Language": "en-US,en;q=0.9",
    "DNT": "1",
    "Sec-CH-UA": '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    "Sec-CH-UA-Mobile": "?0",
    "Sec-CH-UA-Platform": '"macOS"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "Cache-Control": "max-age=0"
  },
  firefox: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Language": "en-US,en;q=0.5",
    "DNT": "1",
    "Upgrade-Insecure-Requests": "1",
    "Cache-Control": "max-age=0"
  },
  safari: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Language": "en-us",
    "DNT": "1",
    "Cache-Control": "max-age=0"
  },
  edge: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Language": "en-US,en;q=0.9",
    "DNT": "1",
    "Sec-CH-UA": '"Not A(Brand";v="99", "Microsoft Edge";v="121", "Chromium";v="121"',
    "Sec-CH-UA-Mobile": "?0",
    "Sec-CH-UA-Platform": '"macOS"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "Cache-Control": "max-age=0"
  }
};
const SIMPLE_BROWSER_HEADERS = {
  chrome: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate",
    "Accept-Language": "en-US,en;q=0.9"
  },
  firefox: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate",
    "Accept-Language": "en-US,en;q=0.5"
  },
  safari: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate",
    "Accept-Language": "en-us"
  },
  edge: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Encoding": "gzip, deflate",
    "Accept-Language": "en-US,en;q=0.9"
  }
};
const LANGUAGE_PREFERENCES = [
  // English variations
  [
    { language: "en-US", quality: 1 },
    { language: "en", quality: 0.9 }
  ],
  [
    { language: "en-GB", quality: 1 },
    { language: "en", quality: 0.9 }
  ],
  [
    { language: "en-CA", quality: 1 },
    { language: "en", quality: 0.9 }
  ],
  [
    { language: "en-AU", quality: 1 },
    { language: "en", quality: 0.9 }
  ],
  // English + other languages
  [
    { language: "en-US", quality: 1 },
    { language: "en", quality: 0.9 },
    { language: "es", quality: 0.5 }
  ],
  [
    { language: "en-US", quality: 1 },
    { language: "en", quality: 0.9 },
    { language: "fr", quality: 0.4 }
  ],
  [
    { language: "en-US", quality: 1 },
    { language: "en", quality: 0.9 },
    { language: "de", quality: 0.3 }
  ],
  [
    { language: "en-US", quality: 1 },
    { language: "en", quality: 0.9 },
    { language: "zh-CN", quality: 0.8 },
    { language: "zh", quality: 0.7 }
  ]
];
const PLATFORM_VALUES = {
  macOS: ['"macOS"'],
  windows: ['"Windows"'],
  linux: ['"Linux"']
};
const BROWSER_VERSIONS = {
  chrome: [
    '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    '"Not A(Brand";v="99", "Google Chrome";v="120", "Chromium";v="120"',
    '"Not A(Brand";v="99", "Google Chrome";v="119", "Chromium";v="119"'
  ],
  edge: [
    '"Not A(Brand";v="99", "Microsoft Edge";v="121", "Chromium";v="121"',
    '"Not A(Brand";v="99", "Microsoft Edge";v="120", "Chromium";v="120"',
    '"Not A(Brand";v="99", "Microsoft Edge";v="119", "Chromium";v="119"'
  ]
};
const DNT_VALUES = ["1", "0"];
const CACHE_CONTROL_VALUES = [
  "max-age=0",
  "no-cache",
  "max-age=0, no-cache"
];
export {
  BROWSER_HEADERS,
  BROWSER_VERSIONS,
  CACHE_CONTROL_VALUES,
  DNT_VALUES,
  LANGUAGE_PREFERENCES,
  PLATFORM_VALUES,
  SIMPLE_BROWSER_HEADERS
};
