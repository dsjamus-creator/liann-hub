import XCTest
final class ContainerTests: XCTestCase {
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
