// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "LiANNCore", platforms: [.macOS(.v13), .iOS(.v16)], products: [.library(name: "LiANNCore", targets: ["LiANNCore"])], targets: [.target(name: "LiANNCore"), .testTarget(name: "LiANNCoreTests", dependencies: ["LiANNCore"])])
