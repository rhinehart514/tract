// Tract's Mac window: the board in its own app, with its own icon in the Dock.
// `tract setup` compiles this into ~/Applications/Tract.app (swiftc, from the Xcode command line tools).
// It shows the board at 127.0.0.1:4317 (TRACT_PORT), starting the server first through the bundle's
// `start` script (`tract open --no-open`) when it isn't up. Quitting leaves the server running:
// agents and the CLI share it.
import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
  var window: NSWindow!
  var web: WKWebView!
  var home: URL?

  func applicationDidFinishLaunching(_ note: Notification) {
    buildMenu()
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .default()
    web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsMagnification = true
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable],
                      backing: .buffered, defer: false)
    window.title = "Tract"
    window.contentView = web
    window.minSize = NSSize(width: 390, height: 600)
    window.center()
    window.setFrameAutosaveName("TractBoard")
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    say("Starting Tract…")
    start()
  }

  let url = URL(string: "http://127.0.0.1:\(ProcessInfo.processInfo.environment["TRACT_PORT"] ?? "4317")")!
  let log = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".local/state/tract/server.log")

  func answers(_ done: @escaping (Bool) -> Void) {
    var r = URLRequest(url: url)
    r.timeoutInterval = 1
    URLSession.shared.dataTask(with: r) { _, res, _ in DispatchQueue.main.async { done((res as? HTTPURLResponse)?.statusCode == 200) } }.resume()
  }

  func show() {
    home = url
    web.load(URLRequest(url: url))
  }

  // Use the board if it's up; else start the server (`tract open --no-open`, which outlives this
  // window and logs where the CLI's does) and wait for it to answer.
  func start() {
    answers { up in
      if up { return self.show() }
      guard let script = Bundle.main.url(forResource: "start", withExtension: nil) else { return self.say("This app is missing its start script. Run `tract setup` again.") }
      try? FileManager.default.createDirectory(at: self.log.deletingLastPathComponent(), withIntermediateDirectories: true)
      if !FileManager.default.fileExists(atPath: self.log.path) { FileManager.default.createFile(atPath: self.log.path, contents: nil) }
      let out = try? FileHandle(forWritingTo: self.log)
      out?.seekToEndOfFile()
      let p = Process()
      p.executableURL = script
      p.standardOutput = out
      p.standardError = out
      do { try p.run() } catch { return self.say("Tract didn't start.", detail: error.localizedDescription) }
      self.wait(tries: 120)
    }
  }

  func wait(tries: Int) {
    answers { up in
      if up { return self.show() }
      if tries == 0 { return self.say("Tract didn't start.", detail: "See why in \(self.log.path), or run `tract` in a terminal.") }
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.wait(tries: tries - 1) }
    }
  }

  func say(_ title: String, detail: String = "") {
    let esc = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
    web.loadHTMLString("""
      <html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#eceef1;font:14px -apple-system,system-ui;color:#111214">
      <div style="max-width:520px;text-align:center"><div style="font-size:16px;font-weight:500">\(esc(title))</div>
      <pre style="white-space:pre-wrap;color:#6b6f76;font:12px ui-monospace,monospace;text-align:left">\(esc(detail))</pre></div></body></html>
      """, baseURL: nil)
  }

  // Links to anywhere but the board open in the browser.
  func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if let url = action.request.url, let host = home?.host, url.host != nil, url.host != host, ["http", "https", "mailto"].contains(url.scheme ?? "") {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    decisionHandler(.allow)
  }

  // target="_blank" and window.open go to the browser too.
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { NSWorkspace.shared.open(url) }
    return nil
  }

  func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
    if !hasVisibleWindows { window.makeKeyAndOrderFront(nil) }
    return true
  }

  @objc func reload() { if let home, web.url == nil { web.load(URLRequest(url: home)) } else { web.reload() } }
  @objc func goHome() { if let home { web.load(URLRequest(url: home)) } }

  // An Edit menu, or copy and paste don't reach the page.
  func buildMenu() {
    let main = NSMenu()
    func menu(_ title: String, _ items: [NSMenuItem]) {
      let m = NSMenu(title: title)
      items.forEach(m.addItem)
      let top = NSMenuItem()
      top.submenu = m
      main.addItem(top)
    }
    func item(_ t: String, _ a: Selector?, _ k: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
      let i = NSMenuItem(title: t, action: a, keyEquivalent: k)
      i.keyEquivalentModifierMask = mods
      return i
    }
    menu("Tract", [item("Hide Tract", #selector(NSApplication.hide(_:)), "h"), .separator(), item("Quit Tract", #selector(NSApplication.terminate(_:)), "q")])
    menu("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
                  item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
                  item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
    menu("View", [item("Portfolio", #selector(goHome), "0", [.command, .shift]), item("Reload", #selector(reload), "r"), .separator(),
                  item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
    menu("Window", [item("Minimize", #selector(NSWindow.miniaturize(_:)), "m"), item("Close", #selector(NSWindow.performClose(_:)), "w")])
    NSApp.mainMenu = main
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
