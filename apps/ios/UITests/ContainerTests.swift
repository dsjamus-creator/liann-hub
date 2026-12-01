import XCTest
final class ContainerTests: XCTestCase {
    func testPublicWebEntryPointsLoadWithoutAnAccount() {
        continueAfterFailure = false
        for id in ["hub", "phrasepath", "phrasepath-notes", "readreveal", "alongside", "polyflow", "pinyin-tiles", "pinyin-puzzle", "mahjong-tones"] {
            let app = XCUIApplication(bundleIdentifier: "com.lwliann.\(id).ios.qa")
            app.launchArguments = []; app.launch()
            let web = app.webViews.matching(identifier: "app-web-content").firstMatch
            XCTAssertTrue(web.waitForExistence(timeout: 15))
            XCTAssertTrue(web.staticTexts.matching(NSPredicate(format: "label.length > 0")).firstMatch.waitForExistence(timeout: 45), "\(id) public/sign-in entry did not render")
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
            app.webViews.buttons["Reset test text"].tap()
            let field = app.webViews.textFields["Test text"]; XCTAssertTrue(field.exists); field.tap(); field.typeText("LiANN iOS text")
            app.webViews.buttons["Save test text"].tap()
            XCTAssertTrue(app.webViews.staticTexts["Saved on this device"].waitForExistence(timeout: 5))
            app.terminate(); app.launch()
            XCTAssertTrue(app.webViews.staticTexts["Restored from this device"].waitForExistence(timeout: 20))
            XCTAssertEqual(app.webViews.textFields["Test text"].value as? String, "LiANN iOS text")
            let attachment = XCTAttachment(screenshot: app.screenshot()); attachment.name = id; attachment.lifetime = .keepAlways; add(attachment)
            app.terminate()
        }
    }
}
