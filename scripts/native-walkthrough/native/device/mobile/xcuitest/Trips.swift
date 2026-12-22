import XCTest

final class Trips: XCTestCase {
  func testTouch() throws {
    continueAfterFailure = true
    let base = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    let task = base.appendingPathComponent("command")
    let done = base.appendingPathComponent("result")
    try "ready".write(to: base.appendingPathComponent("ready"), atomically: true, encoding: .utf8)
    var previous = ""
    for _ in 0..<36000 {
      Thread.sleep(forTimeInterval: 0.06)
      guard let input = try? String(contentsOf: task), input != previous else { continue }
      previous = input
      let args = input.split(separator: " ").map(String.init)
      if args[0] == "stop" { return }
      if args.count < 3 { continue }
      let app = XCUIApplication(bundleIdentifier: args[1])
      var result = "ok"
      // Reattach after simctl has reinstalled the same bundle.
      if app.state != .runningForeground { app.activate() }
      if !app.wait(for: .runningForeground, timeout: 2) {
        result = "inactive"
      } else {
        func point(_ i: Int) -> XCUICoordinate {
          app.coordinate(
            withNormalizedOffset: CGVector(dx: Double(args[i])!, dy: Double(args[i + 1])!))
        }
        switch args[2] {
        case "tap": point(3).tap()
        case "swipe": point(3).press(forDuration: 0.08, thenDragTo: point(5))
        case "type": app.typeText(args[3])
        default: break
        }
      }
      try (args[0] + " " + result).write(to: done, atomically: true, encoding: .utf8)
    }
  }
}
