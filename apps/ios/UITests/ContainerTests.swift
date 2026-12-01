import XCTest
final class ContainerTests: XCTestCase {
    func testPublicWebEntryPointsLoadWithoutAnAccount() {
        continueAfterFailure = false
        for id in ["hub", "phrasepath", "phrasepath-notes", "readreveal", "alongside", "polyflow", "pinyin-tiles", "pinyin-puzzle", "mahjong-tones"] {
            let app = XCUIApplication(bundleIdentifier: "com.lwliann.\(id).ios.qa")
            app.launch(); XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 15))
            let loaded = NSPredicate { _, _ in !app.webViews.staticTexts.allElementsBoundByIndex.filter { !$0.label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.isEmpty }
            XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: loaded, object: nil)], timeout: 45), .completed, "\(id) public/sign-in entry did not render")
            XCTAssertFalse(app.staticTexts["web-message"].exists, "\(id) reported a navigation error")
            let screenshot = XCTAttachment(screenshot: app.screenshot()); screenshot.name = id + "-public-entry"; screenshot.lifetime = .keepAlways; add(screenshot)
            app.terminate()
        }
    }
    func testAllAppContainersPersistTextAndFit() {
        continueAfterFailure = false
        let ids = ["hub", "phrasepath", "phrasepath-notes", "readreveal", "alongside", "polyflow", "pinyin-tiles", "pinyin-puzzle", "mahjong-tones"]
        for id in ids {
            let app = XCUIApplication(bundleIdentifier: "com.lwliann.\(id).ios.qa")
            app.launchArguments = ["--container-test"]; app.launch()
            let marker = app.webViews.staticTexts["iOS container test"]
            XCTAssertTrue(marker.waitForExistence(timeout: 20), "\(id) WebKit container did not load")
            let field = app.webViews.textFields["Test text"]; XCTAssertTrue(field.exists); field.tap(); field.typeText("LiANN iOS text")
            app.webViews.buttons["Save test text"].tap()
            XCTAssertTrue(app.webViews.staticTexts["Saved on this device"].waitForExistence(timeout: 5))
            let attachment = XCTAttachment(screenshot: app.screenshot()); attachment.name = id; attachment.lifetime = .keepAlways; add(attachment)
            app.terminate()
        }
    }
}
