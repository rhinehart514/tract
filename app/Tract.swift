// Tract's Mac app: the board in its own window, with its own place in the Dock.
// `tract setup` compiles this into ~/Applications/Tract.app (src/macapp.ts). It holds no product logic:
//   - it keeps Tract running: starts the server through the bundle's `start` script, and again if it stops;
//   - it shows the page at 127.0.0.1, and gives it what a browser tab can't have: a window without
//     browser furniture, menus and keys, a count in the Dock, notifications, and tract:// links;
//   - links to anywhere else open in the browser.
// The page talks to it with small messages (web/src/lib/mac.ts). Closing the window keeps the app in the
// Dock, still counting; quitting leaves the server up, because agents and the command line share it.
import Cocoa
import ServiceManagement
import UserNotifications
import WebKit

let BAR: CGFloat = 48  // the top of the page's frame, which the window's three buttons sit in

// The page reaches under the title bar, where a press would move the window. The page says which presses do.
final class Page: WKWebView {
  override var mouseDownCanMoveWindow: Bool { false }
}

final class Tract: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
  // Opened from Finder it has none of the terminal's settings, so setup wrote down the address it saw.
  // The start script is handed this same one: the two can't disagree.
  let port = ProcessInfo.processInfo.environment["TRACT_PORT"] ?? Bundle.main.object(forInfoDictionaryKey: "TractPort") as? String ?? "4317"
  lazy var home = URL(string: "http://127.0.0.1:\(port)/")!
  var window: NSWindow!
  var web: WKWebView!
  var popups: [WKWebView] = []
  var press: NSEvent?  // the last mouse press, which is what a window drag starts from
  var wanted: String?  // where a link asked to go before the page was there to go
  var key: String?  // the running server's launch key, as the page on screen has it
  var ready = false
  var missed = 0
  var starting = false
  var places: [(name: String, to: String, waits: Int)] = []
  let goMenu = NSMenu(title: "Go")

  // ---- opening

  func applicationWillFinishLaunching(_ n: Notification) {
    UNUserNotificationCenter.current().delegate = self
    buildMenu()
  }

  func applicationDidFinishLaunching(_ n: Notification) {
    let config = WKWebViewConfiguration()
    config.userContentController.add(self, name: "tract")
    config.userContentController.addUserScript(WKUserScript(source: Self.page, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    // The window can be closed while the app still counts what waits.
    config.preferences.inactiveSchedulingPolicy = .none
    web = Page(frame: .zero, configuration: config)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsMagnification = false
    web.allowsBackForwardNavigationGestures = true
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.title = "Tract"
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.isReleasedWhenClosed = false
    window.tabbingMode = .disallowed
    window.backgroundColor = .white
    // The page is always light, so its buttons are too: a dark Mac's are all but white on it.
    window.appearance = NSAppearance(named: .aqua)
    window.contentView = web
    window.minSize = NSSize(width: 420, height: 560)
    window.delegate = self
    window.center()
    window.setFrameAutosaveName("Tract")
    window.makeKeyAndOrderFront(nil)
    placeButtons()
    NSEvent.addLocalMonitorForEvents(matching: .leftMouseDown) { [weak self] e in self?.press = e; return e }
    say("Starting Tract…")
    beat()
    Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.beat() }
  }

  // ---- keeping Tract running

  // Is Tract there, and is it the one this page came from? A server that started again has a new key,
  // and the page on screen has to be read again before anything in it can be pressed.
  func beat() {
    var r = URLRequest(url: home)
    r.timeoutInterval = 4
    r.cachePolicy = .reloadIgnoringLocalCacheData
    URLSession.shared.dataTask(with: r) { data, res, _ in
      let ok = (res as? HTTPURLResponse)?.statusCode == 200
      let html = ok ? String(data: data ?? Data(), encoding: .utf8) ?? "" : ""
      let key = html.range(of: #"name="tract-key" content="[^"]+""#, options: .regularExpression).map { String(html[$0]) }
      DispatchQueue.main.async { key != nil ? self.up(key!) : self.down(another: ok) }
    }.resume()
  }

  func up(_ now: String) {
    missed = 0
    starting = false
    if now == key { return }
    guard key != nil else { return load(now) }
    // Never from under words half typed: those are kept until they're sent or put down.
    web.evaluateJavaScript("(e => !!e && (e.isContentEditable || 'value' in e) && !!(e.value ?? e.textContent))(document.activeElement)") { typing, _ in
      if (typing as? Bool) != true { self.load(now) }
    }
  }

  func load(_ now: String) {
    let at = wanted ?? web.url.flatMap { $0.host == home.host ? $0.fragment.map { "#" + $0 } : nil } ?? UserDefaults.standard.string(forKey: "at") ?? "#/"
    wanted = nil
    key = now
    ready = false
    let to = URL(string: at, relativeTo: home)?.absoluteURL ?? home
    // The same address with another hash is a jump, not a load: ask for the page itself.
    if web.url?.host == home.host, web.url?.absoluteString == to.absoluteString { web.reloadFromOrigin() } else { web.load(URLRequest(url: to, cachePolicy: .reloadIgnoringLocalCacheData)) }
  }

  func down(another: Bool) {
    missed += 1
    if another { return say("Something else is using Tract's address.", "Another program answers at \(home.absoluteString). Quit it and Tract opens by itself.") }
    // Once is a busy computer; with a page open, wait to be sure.
    if starting || (key != nil && missed < 3) { return }
    guard let script = Bundle.main.url(forResource: "start", withExtension: nil) else { return say("Tract needs setting up again.", "Run tract setup in a terminal.") }
    starting = true
    let p = Process()
    let err = Pipe()
    p.executableURL = script
    p.arguments = [port]
    p.standardOutput = FileHandle.nullDevice
    p.standardError = err
    p.terminationHandler = { p in
      let why = String(data: err.fileHandleForReading.availableData, encoding: .utf8) ?? ""
      DispatchQueue.main.async {
        self.starting = false
        if p.terminationStatus != 0, self.key == nil { self.say("Tract didn't start.", why + "\n\nTrying again…") } else { self.beat() }
      }
    }
    // Held up this long, it's most likely macOS asking about a folder the products are in.
    DispatchQueue.main.asyncAfter(deadline: .now() + 4) { if self.starting, p.isRunning { self.say("Starting Tract…", "If macOS asks whether Tract may read a folder, choose Allow. It's where your projects are.") } }
    do { try p.run() } catch {
      starting = false
      say("Tract didn't start.", error.localizedDescription)
    }
  }

  func say(_ title: String, _ detail: String = "") {
    let esc = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
    if key != nil { return }
    web.loadHTMLString("""
      <body style="margin:0;height:100vh;display:grid;place-items:center;background:#fff;font:14px/1.5 -apple-system;color:#111214;-webkit-user-select:none;cursor:default">
      <div style="max-width:440px;padding:24px;text-align:center">\(esc(title))<div style="margin-top:6px;white-space:pre-wrap;color:#6b6f76;font-size:13px">\(esc(detail))</div></div></body>
      """, baseURL: nil)
  }

  // ---- the page

  static let page = """
    document.documentElement.dataset.mac = "window";
    addEventListener("mousedown", e => {
      if (e.button || e.clientY >= \(Int(BAR)) || !(e.target instanceof Element)) return;
      if (!e.target.closest("[data-bar]") || e.target.closest("a,button,input,textarea,select,[role=dialog],[role=menu],[contenteditable]")) return;
      webkit.messageHandlers.tract.postMessage({ do: e.detail === 2 ? "zoom" : "drag" });
    });
    """

  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == home.host, let b = m.body as? [String: Any] else { return }
    switch b["do"] as? String {
    case "drag":
      if let press { window.performDrag(with: press) }
    case "zoom":
      // What a double click on a title bar does is the person's own setting.
      switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
      case "Minimize": window.performMiniaturize(nil)
      case "None": break
      default: window.performZoom(nil)
      }
    case "ready":
      ready = true
      size(web.pageZoom)
      if let to = wanted { wanted = nil; go(to) }
    case "at":
      UserDefaults.standard.set(b["to"] as? String, forKey: "at")
    case "waiting":
      let n = b["count"] as? Int ?? 0
      NSApp.dockTile.badgeLabel = n > 0 ? "\(n)" : nil
      places = (b["places"] as? [[String: Any]] ?? []).compactMap { p in
        guard let name = p["name"] as? String, let to = p["to"] as? String else { return nil }
        return (name, to, p["waits"] as? Int ?? 0)
      }
    case "notify":
      notify(b["title"] as? String ?? "Tract", b["body"] as? String ?? "", b["to"] as? String ?? "#/")
    default: break
    }
  }

  func go(_ to: String) {
    guard to.hasPrefix("#/") else { return }
    show()
    guard ready, let s = try? JSONEncoder().encode(to), let js = String(data: s, encoding: .utf8) else { return wanted = to }
    web.evaluateJavaScript("location.hash = \(js)")
  }

  func outside(_ url: URL) -> Bool { ["http", "https", "mailto"].contains(url.scheme ?? "") && !(url.host == home.host && url.port == home.port) }

  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = a.request.url, outside(url), a.targetFrame?.isMainFrame != false else { return decisionHandler(.allow) }
    NSWorkspace.shared.open(url)
    decisionHandler(.cancel)
    popups.removeAll { $0 === w }
  }

  // A new window is a page somewhere else: it opens in the browser. One opened empty, to be sent
  // somewhere once a yes has landed, is held out of sight until it says where.
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
    if let url = a.request.url, outside(url) { NSWorkspace.shared.open(url); return nil }
    let held = WKWebView(frame: .zero, configuration: c)
    held.navigationDelegate = self
    held.uiDelegate = self
    popups.append(held)
    return held
  }
  func webViewDidClose(_ w: WKWebView) { popups.removeAll { $0 === w } }

  // WebKit ended the page (memory, a crash): read it again where it was.
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { if w === web { ready = false; w.reload() } }

  // alert(), confirm() and a file picker, which a web view leaves to its app.
  func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) {
    let a = NSAlert(); a.messageText = m; a.beginSheetModal(for: window) { _ in done() }
  }
  func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
    let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
    a.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
  }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
    let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = p.allowsDirectories
    o.beginSheetModal(for: window) { done($0 == .OK ? o.urls : nil) }
  }

  // ---- notifications

  func notify(_ title: String, _ body: String, _ to: String) {
    if NSApp.isActive && window.isVisible { return }
    let center = UNUserNotificationCenter.current()
    center.requestAuthorization(options: [.alert, .sound]) { ok, _ in
      guard ok else { return }
      let c = UNMutableNotificationContent()
      c.title = title
      c.body = body
      c.userInfo = ["to": to]
      center.add(UNNotificationRequest(identifier: to, content: c, trigger: nil))
    }
  }
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
    if let to = r.notification.request.content.userInfo["to"] as? String { go(to) }
    done()
  }

  // ---- tract://open#/in/acme

  func application(_ a: NSApplication, open urls: [URL]) {
    guard let to = urls.first(where: { $0.scheme == "tract" }) else { return }
    let hash = "#" + (to.fragment(percentEncoded: true) ?? "/")
    if web == nil { wanted = hash } else { go(hash) }
  }

  // ---- the window

  func show() {
    if window.isMiniaturized { window.deminiaturize(nil) }
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { show(); return false }
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }

  // The three buttons, centred in the page's own bar.
  func placeButtons() {
    guard !window.styleMask.contains(.fullScreen), let close = window.standardWindowButton(.closeButton), let bar = close.superview?.superview else { return }
    bar.frame = NSRect(x: 0, y: window.frame.height - BAR, width: window.frame.width, height: BAR)
    for (i, b) in [close, window.standardWindowButton(.miniaturizeButton), window.standardWindowButton(.zoomButton)].compactMap({ $0 }).enumerated() {
      b.setFrameOrigin(NSPoint(x: 18 + CGFloat(i) * 22, y: (BAR - b.frame.height) / 2))
    }
  }
  func windowDidResize(_ n: Notification) { placeButtons() }
  func windowDidBecomeKey(_ n: Notification) { placeButtons() }
  func windowDidResignKey(_ n: Notification) { placeButtons() }
  func windowDidEnterFullScreen(_ n: Notification) { web.evaluateJavaScript("document.documentElement.dataset.mac = 'full'") }
  func windowWillExitFullScreen(_ n: Notification) { web.evaluateJavaScript("document.documentElement.dataset.mac = 'window'") }
  func windowDidExitFullScreen(_ n: Notification) { placeButtons() }

  // ---- menus

  @objc func goTo(_ i: NSMenuItem) { if let to = i.representedObject as? String { go(to) } }
  @objc func back() { web.goBack() }
  @objc func forward() { web.goForward() }
  @objc func reload() { key = nil; beat() }
  @objc func find() { show(); web.evaluateJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))") }
  @objc func bigger() { size(min(web.pageZoom + 0.1, 2)) }
  @objc func smaller() { size(max(web.pageZoom - 0.1, 0.6)) }
  @objc func actual() { size(1) }
  // The window's buttons keep their size, so the page is told how much room that is in its own.
  func size(_ zoom: CGFloat) {
    web.pageZoom = zoom
    web.evaluateJavaScript("document.documentElement.style.setProperty('--mac-zoom', '\(zoom)')")
  }
  @objc func atLogin() {
    let me = SMAppService.mainApp
    do { try me.status == .enabled ? me.unregister() : me.register() } catch { NSAlert(error: error).runModal() }
  }

  func item(_ t: String, _ a: Selector?, _ k: String = "", _ mods: NSEvent.ModifierFlags = .command, to: String? = nil) -> NSMenuItem {
    let i = NSMenuItem(title: t, action: a, keyEquivalent: k)
    i.keyEquivalentModifierMask = mods
    i.representedObject = to
    return i
  }

  // Go is written each time it opens: the businesses there are now.
  func menuNeedsUpdate(_ m: NSMenu) {
    if m === goMenu { return fillGo() }
    m.item(withTitle: "Open at Login")?.state = SMAppService.mainApp.status == .enabled ? .on : .off
  }
  func fillGo() {
    goMenu.removeAllItems()
    [item("Back", #selector(back), "["), item("Forward", #selector(forward), "]"), .separator(),
     item("Home", #selector(goTo), "1", to: "#/"), item("Agents", #selector(goTo), "2", to: "#/agents"), .separator()].forEach(goMenu.addItem)
    for (i, p) in places.enumerated() { goMenu.addItem(item(p.name, #selector(goTo), i < 7 ? "\(i + 3)" : "", to: p.to)) }
    if !places.isEmpty { goMenu.addItem(.separator()) }
    goMenu.addItem(item("Find or Ask…", #selector(find), "k"))
  }
  func applicationDockMenu(_ a: NSApplication) -> NSMenu? {
    let m = NSMenu()
    m.addItem(item("Home", #selector(goTo), to: "#/"))
    m.addItem(item("Agents", #selector(goTo), to: "#/agents"))
    places.forEach { m.addItem(item($0.waits > 0 ? "\($0.name)  ·  \($0.waits)" : $0.name, #selector(goTo), to: $0.to)) }
    return m
  }

  func buildMenu() {
    let main = NSMenu()
    func menu(_ m: NSMenu, _ items: [NSMenuItem]) {
      items.forEach(m.addItem)
      let top = NSMenuItem()
      top.submenu = m
      main.addItem(top)
    }
    let own = NSMenu(title: "Tract")
    own.delegate = self
    menu(own, [item("About Tract", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
               item("Settings…", #selector(goTo), ",", to: "#/s/settings"), item("Open at Login", #selector(atLogin)), .separator(),
               item("Hide Tract", #selector(NSApplication.hide(_:)), "h"), item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
               .separator(), item("Quit Tract", #selector(NSApplication.terminate(_:)), "q")])
    menu(NSMenu(title: "File"), [item("Start a Business…", #selector(goTo), "n", to: "#/s/start"), .separator(), item("Close Window", #selector(NSWindow.performClose(_:)), "w")])
    menu(NSMenu(title: "Edit"), [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
                                 item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"),
                                 item("Paste and Match Style", #selector(NSTextView.pasteAsPlainText(_:)), "v", [.command, .shift, .option]), item("Select All", #selector(NSText.selectAll(_:)), "a")])
    menu(NSMenu(title: "View"), [item("Reload", #selector(reload), "r"), .separator(), item("Actual Size", #selector(actual), "0"), item("Zoom In", #selector(bigger), "+"), item("Zoom Out", #selector(smaller), "-"), .separator(),
                                 item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
    goMenu.delegate = self
    menu(goMenu, [])
    fillGo()
    let win = NSMenu(title: "Window")
    menu(win, [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:)))])
    NSApp.windowsMenu = win
    NSApp.mainMenu = main
  }
}

let app = NSApplication.shared
let tract = Tract()
app.delegate = tract
app.setActivationPolicy(.regular)
app.run()
