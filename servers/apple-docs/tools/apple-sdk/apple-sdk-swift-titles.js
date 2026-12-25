const SWIFT_TOOLCHAIN_TITLES = [
  "Swift",
  "Swift 5.6",
  "Swift 5.7",
  "Swift Compiler",
  "Swift Interoperability with C/C++",
  "Swift Macros Build Performance",
  "Swift Package Manager",
  "Swift Packages",
  "Swift Standard Library",
  "Swift and C++ Interoperability",
  "Swift/C++ Interoperability"
];
const SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES = ["SwiftData", "SwiftUI", "SwiftUI Previews", "Swift Splash", "Swift Refactoring"];
const SWIFT_VERSIONED_TITLE = /^Swift \d+(\.\d+)*$/;
function classifySwiftTitle(title) {
  const lower = title.toLowerCase();
  if (SWIFT_TOOLCHAIN_TITLES.some((t) => t.toLowerCase() === lower) || SWIFT_VERSIONED_TITLE.test(title)) {
    return "toolchain";
  }
  return SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES.some((t) => t.toLowerCase() === lower) ? "framework" : "unclassified";
}
export {
  SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES,
  SWIFT_TOOLCHAIN_TITLES,
  classifySwiftTitle
};
