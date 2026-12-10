import SwiftUI
import AppKit
import Foundation

struct Account: Decodable { let id: Int; let name: String; let username: String; let role: String }
struct Me: Decodable { let account: Account?; let setupRequired: Bool }
struct Login: Decodable { let account: Account }
struct Success: Decodable { let ok: Bool }
struct APIError: Error, LocalizedError {
    let status: Int; let message: String
    var errorDescription: String? { message }
}
struct ErrorBody: Decodable { let error: String }
enum AccessStatus: String, Codable, CaseIterable, Identifiable {
    case active, restricted, blocked
    var id: String { rawValue }
    var title: String {
        switch self { case .active: "Aktiv"; case .restricted: "Eingeschränkt"; case .blocked: "Gesperrt" }
    }
    var color: Color {
        switch self { case .active: .green; case .restricted: .orange; case .blocked: .red }
    }
    var explanation: String {
        switch self {
        case .active: "Die Lehrkraft kann KlassenDeck normal nutzen."
        case .restricted: "Die Lehrkraft kann ihr Konto öffnen, aber keine Lehrkraft-Funktionen nutzen."
        case .blocked: "Die Anmeldung wird gesperrt und bestehende Sitzungen werden sofort beendet."
        }
    }
}
struct Teacher: Decodable, Identifiable {
    let id: Int; let name: String; let username: String; let created_at: Double
    let access_status: AccessStatus
    let access_reason: String
    let access_updated_at: Double?
    let valid_sessions: Int
}
struct AccessChange: Encodable { let status: AccessStatus; let reason: String }
struct Invite: Decodable, Identifiable {
    let id: Int; let recipient: String; let created_at: Double; let expires_at: Double
    let redeemed_at: Double?; let revoked_at: Double?; let redeemed_name: String?; let status: String
    var statusText: String {
        switch status { case "open": "Offen"; case "redeemed": "Eingelöst"; case "expired": "Abgelaufen"; case "revoked": "Zurückgezogen"; default: status }
    }
    var color: Color {
        switch status { case "open": .blue; case "redeemed": .green; case "revoked": .red; default: .secondary }
    }
}
struct InviteList: Decodable { let invitations: [Invite] }
struct CreatedInvite: Decodable { let link: String; let expiresAt: Double }
struct Counts: Decodable { let open: Int; let redeemed: Int; let expired: Int; let revoked: Int }
struct Overview: Decodable {
    let teachers: [Teacher]; let counts: Counts; let activeTeacherSessions: Int
    let serverTime: Double; let uptimeSeconds: Int
}
struct Credentials: Encodable { let username: String; let password: String }
struct Setup: Encodable { let name: String; let username: String; let password: String }
struct NewInvite: Encodable { let recipient: String; let expiresAt: Int64 }
struct Empty: Encodable {}

final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
final class API {
    let origin: URL
    private let session: URLSession
    init(_ raw: String) throws {
        guard var c = URLComponents(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
              let scheme = c.scheme?.lowercased(), let host = c.host?.lowercased(),
              c.user == nil, c.password == nil, c.query == nil, c.fragment == nil,
              c.path.isEmpty || c.path == "/",
              scheme == "https" || (scheme == "http" && ["localhost", "127.0.0.1"].contains(host))
        else { throw APIError(status: 0, message: "Gib eine vollständige HTTPS-Adresse oder http://localhost:3000 ein.") }
        c.scheme = scheme; c.host = host; c.path = ""
        if (scheme == "https" && c.port == 443) || (scheme == "http" && c.port == 80) { c.port = nil }
        guard let url = c.url else { throw APIError(status: 0, message: "Ungültige Serveradresse.") }
        origin = url
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        config.httpShouldSetCookies = true
        config.httpCookieAcceptPolicy = .always
        session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }
    deinit { session.invalidateAndCancel() }
    func clear() {
        session.configuration.httpCookieStorage?.cookies?.forEach { session.configuration.httpCookieStorage?.deleteCookie($0) }
    }
    func get<T: Decodable>(_ path: String) async throws -> T { try await request(path, data: nil) }
    func post<T: Decodable, B: Encodable>(_ path: String, _ body: B) async throws -> T {
        try await request(path, data: JSONEncoder().encode(body))
    }
    private func request<T: Decodable>(_ path: String, data: Data?) async throws -> T {
        var request = URLRequest(url: origin.appendingPathComponent("api").appendingPathComponent(path))
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let data {
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue(origin.absoluteString, forHTTPHeaderField: "Origin")
            request.httpBody = data
        }
        let (bytes, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError(status: 0, message: "Keine gültige Serverantwort.") }
        guard (200..<300).contains(http.statusCode) else {
            let message = (try? JSONDecoder().decode(ErrorBody.self, from: bytes).error) ?? "Serverfehler (HTTP \(http.statusCode))."
            throw APIError(status: http.statusCode, message: message)
        }
        return try JSONDecoder().decode(T.self, from: bytes)
    }
}

@MainActor final class AdminModel: ObservableObject {
    @Published var serverAddress = UserDefaults.standard.string(forKey: "serverAddress") ?? "http://localhost:3000"
    @Published var account: Account?
    @Published var overview: Overview?
    @Published var invitations: [Invite] = []
    @Published var connection = "Noch nicht geprüft"
    @Published var connected = false
    @Published var setupRequired = false
    @Published var busy = false
    @Published var refreshing = false
    @Published var error = ""
    @Published var note = ""
    @Published var createdLink: CreatedInvite?
    @Published var localRunning = false
    @Published var lastUpdate: Date?
    private var api: API?
    private var localProcess: Process?
    var isLocal: Bool { serverAddress.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/")) == "http://localhost:3000" }
    var project: URL {
        let path = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        if FileManager.default.fileExists(atPath: path.appendingPathComponent("server/index.mjs").path) { return path }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Documents/KlassenDeck")
    }
    var node: URL? {
        ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"].first(where: { FileManager.default.isExecutableFile(atPath: $0) }).map { URL(fileURLWithPath: $0) }
    }
    func check() async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        error = ""
        do {
            let client = try API(serverAddress)
            let me: Me = try await client.get("auth/me")
            api = client; serverAddress = client.origin.absoluteString
            UserDefaults.standard.set(serverAddress, forKey: "serverAddress")
            connected = true; setupRequired = me.setupRequired
            connection = "Server erreichbar"
        } catch {
            connected = false; setupRequired = false; connection = "Nicht verbunden"
            self.error = error.localizedDescription
        }
    }
    func login(_ username: String, _ password: String) async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        error = ""; note = ""
        do {
            let client = try API(serverAddress)
            let result: Login = try await client.post("auth/login", Credentials(username: username.trimmingCharacters(in: .whitespacesAndNewlines), password: password))
            guard result.account.role == "admin" else {
                let _: Success? = try? await client.post("auth/logout", Empty())
                throw APIError(status: 403, message: "Nur Administratoren dürfen diese App verwenden.")
            }
            api = client; account = result.account; connected = true; setupRequired = false
            serverAddress = client.origin.absoluteString
            UserDefaults.standard.set(serverAddress, forKey: "serverAddress")
            await refresh()
        } catch { self.error = error.localizedDescription }
    }
    func logout() async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        do { if let api { let _: Success = try await api.post("auth/logout", Empty()) } }
        catch { note = "Lokale Anmeldung beendet; die Sitzung konnte auf dem Server nicht widerrufen werden." }
        clearAccount()
    }
    private func clearAccount() {
        api?.clear(); api = nil; account = nil; overview = nil; invitations = []; createdLink = nil; lastUpdate = nil
    }
    private func report(_ err: Error) {
        if let e = err as? APIError, e.status == 401 || e.status == 403 {
            clearAccount(); error = "Bitte melde dich erneut als Administrator an."
        } else { error = err.localizedDescription }
    }
    func refresh() async {
        guard let api, account != nil, !refreshing else { return }
        refreshing = true; defer { refreshing = false }
        do {
            async let o: Overview = api.get("admin/overview")
            async let i: InviteList = api.get("invitations")
            let (newOverview, newInvites) = try await (o,i)
            guard account != nil, self.api === api else { return }
            overview = newOverview; invitations = newInvites.invitations; lastUpdate = Date()
            connected = true; connection = "Server erreichbar"; error = ""
        } catch {
            connected = false; connection = "Aktualisierung fehlgeschlagen"
            report(error)
        }
    }
    func invite(_ recipient: String, _ date: Date) async {
        guard let api, !busy else { return }
        busy = true; defer { busy = false }
        error = ""
        do {
            let created: CreatedInvite = try await api.post("invitations", NewInvite(recipient: recipient, expiresAt: Int64(date.timeIntervalSince1970 * 1000)))
            createdLink = created
            await refresh()
        } catch { report(error) }
    }
    func revoke(_ invite: Invite) async {
        guard let api, !busy else { return }
        busy = true; defer { busy = false }; error = ""
        do {
            let _: Success = try await api.post("invitations/\(invite.id)/revoke", Empty())
            createdLink = nil
            await refresh()
        } catch { report(error) }
    }
    func changeAccess(_ teacher: Teacher, _ status: AccessStatus, _ reason: String) async -> Bool {
        guard let api, !busy, !refreshing else { return false }
        busy = true; defer { busy = false }; error = ""; note = ""
        do {
            let _: Success = try await api.post("admin/teachers/\(teacher.id)/access", AccessChange(status: status, reason: reason))
            await refresh()
            note = teacher.name + ": Kontostatus auf " + status.title + " gesetzt."
            return true
        } catch { report(error); return false }
    }
    func endSessions(_ teacher: Teacher) async -> Bool {
        guard let api, !busy, !refreshing else { return false }
        busy = true; defer { busy = false }; error = ""; note = ""
        do {
            let _: Success = try await api.post("admin/teachers/\(teacher.id)/revoke-sessions", Empty())
            await refresh()
            note = "Alle Sitzungen von " + teacher.name + " beendet."
            return true
        } catch { report(error); return false }
    }
    private func localEnvironment() -> [String: String] {
        var env = ProcessInfo.processInfo.environment
        env["HOST"] = "127.0.0.1"; env["PORT"] = "3000"; env["KLASSENDECK_ORIGIN"] = "http://localhost:3000"
        env["KLASSENDECK_DB"] = project.appendingPathComponent("server/data/klassendeck.sqlite").path
        env.removeValue(forKey: "NODE_OPTIONS")
        return env
    }
    func startLocal() async {
        guard isLocal, !busy, localProcess?.isRunning != true else { return }
        error = ""; note = ""
        guard let node, FileManager.default.fileExists(atPath: project.appendingPathComponent("server/index.mjs").path) else {
            error = "Node.js oder der KlassenDeck-Projektordner wurde nicht gefunden."; return
        }
        let process = Process()
        process.executableURL = node; process.arguments = ["server/index.mjs"]
        process.currentDirectoryURL = project; process.environment = localEnvironment()
        process.standardOutput = FileHandle.nullDevice; process.standardError = FileHandle.nullDevice
        do {
            try process.run(); localProcess = process; localRunning = true
            process.terminationHandler = { [weak self] _ in Task { @MainActor in self?.localRunning = false } }
            try await Task.sleep(for: .seconds(1))
            await check()
            if !process.isRunning && !connected { self.error = "Der lokale Server konnte nicht gestartet werden. Prüfe den Port 3000 sowie Node.js." }
        } catch { self.error = error.localizedDescription }
    }
    func stopLocal() {
        if localProcess?.isRunning == true { localProcess?.terminate(); localRunning = false; connected = false; connection = "Lokaler Server gestoppt"; clearAccount() }
    }
    func setup(_ name: String, _ username: String, _ password: String) async {
        guard isLocal, !busy, let node else { error = "Die Ersteinrichtung ist nur auf diesem lokalen Mac mit Node.js möglich."; return }
        busy = true; defer { busy = false }
        error = ""; note = ""
        let project = project
        let environment = localEnvironment()
        do {
            let input = try JSONEncoder().encode(Setup(name: name, username: username, password: password))
            try await Task.detached {
                let p = Process(); let stdin = Pipe(); let output = Pipe()
                p.executableURL = node; p.currentDirectoryURL = project; p.environment = environment
                p.arguments = ["server/auth/setup-admin-local.mjs"]
                p.standardInput = stdin; p.standardOutput = output; p.standardError = output
                try p.run()
                try stdin.fileHandleForWriting.write(contentsOf: input); try stdin.fileHandleForWriting.close()
                let result = output.fileHandleForReading.readDataToEndOfFile()
                p.waitUntilExit()
                let message = String(data: result, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "Einrichtung fehlgeschlagen."
                if p.terminationStatus != 0 { throw APIError(status: 0, message: message) }
            }.value
            setupRequired = false; note = "Administratorkonto erstellt. Du kannst dich jetzt anmelden."
        } catch { self.error = error.localizedDescription }
    }
}

func dateText(_ ms: Double) -> String { Date(timeIntervalSince1970: ms / 1000).formatted(date: .abbreviated, time: .shortened) }
enum Section: String, CaseIterable, Identifiable {
    case overview = "Übersicht", teachers = "Lehrkräfte", invites = "Einladungen", settings = "Server"
    var id: String { rawValue }
    var icon: String {
        switch self { case .overview: "square.grid.2x2"; case .teachers: "person.2"; case .invites: "envelope"; case .settings: "server.rack" }
    }
}

struct StatusIndicator: View {
    let connected: Bool; let text: String
    var body: some View {
        Label(text, systemImage: connected ? "checkmark.circle.fill" : "circle.dotted")
            .font(.caption.weight(.medium)).foregroundStyle(connected ? Color.green : Color.secondary)
    }
}
struct Metric: View {
    let name: String; let value: String; let icon: String; let tint: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Image(systemName: icon).font(.system(size: 19, weight: .semibold)).foregroundStyle(tint)
            Text(value).font(.system(size: 33, weight: .semibold, design: .rounded)).monospacedDigit()
            Text(name).font(.subheadline).foregroundStyle(.secondary)
        }.frame(maxWidth: .infinity, alignment: .leading).padding(20)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(.quaternary, lineWidth: 1))
    }
}
struct Banner: View {
    let text: String; var error = true
    var body: some View {
        Label(text, systemImage: error ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
            .font(.callout).foregroundStyle(error ? Color.red : Color.green)
            .frame(maxWidth: .infinity, alignment: .leading).padding(12)
            .background((error ? Color.red : Color.green).opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
            .textSelection(.enabled)
    }
}
struct LoginView: View {
    @ObservedObject var model: AdminModel
    @State private var username = ""; @State private var password = ""; @State private var setupSheet = false
    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                Image(systemName: "rectangle.stack.badge.person.crop").font(.system(size: 52, weight: .light)).foregroundStyle(.blue)
                    .padding(22).background(.blue.opacity(0.10), in: RoundedRectangle(cornerRadius: 28))
                VStack(spacing: 5) {
                    Text("KlassenDeck").font(.largeTitle.bold())
                    Text("Private Verwaltung").font(.title3).foregroundStyle(.secondary)
                }
                VStack(alignment: .leading, spacing: 12) {
                    Text("Server").font(.caption.bold()).foregroundStyle(.secondary)
                    HStack { TextField("Serveradresse", text: $model.serverAddress); Button("Prüfen") { Task { await model.check() } } }
                    StatusIndicator(connected: model.connected, text: model.connection)
                    Divider()
                    TextField("Benutzername", text: $username).textContentType(.username)
                    SecureField("Passwort", text: $password).textContentType(.password)
                    Button { Task { await model.login(username, password); password = "" } } label: {
                        Text("Als Administrator anmelden").frame(maxWidth: .infinity)
                    }.buttonStyle(.borderedProminent).controlSize(.large).keyboardShortcut(.defaultAction)
                        .disabled(username.isEmpty || password.isEmpty || model.busy)
                    if model.isLocal {
                        Divider()
                        HStack {
                            Button("Lokalen Server starten") { Task { await model.startLocal() } }.disabled(model.busy || model.connected || model.localRunning)
                            Spacer()
                            Button("Ersteinrichtung") { model.error = ""; setupSheet = true }.disabled(model.busy)
                        }
                        if model.setupRequired { Text("Das erste Administratorkonto fehlt noch. Öffne die Ersteinrichtung.").font(.caption).foregroundStyle(.secondary) }
                    }
                    if !model.error.isEmpty { Banner(text: model.error) }
                    if !model.note.isEmpty { Banner(text: model.note, error: false) }
                }.textFieldStyle(.roundedBorder).padding(24)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 20))
                Text("Nur für die KlassenDeck-Verwaltung. Lehrkräfte nutzen die Webseite.").font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }.frame(maxWidth: 460).padding(40).frame(maxWidth: .infinity)
        }.sheet(isPresented: $setupSheet) { SetupView(model: model) }
    }
}
struct SetupView: View {
    @ObservedObject var model: AdminModel
    @Environment(\.dismiss) var dismiss
    @State private var name = ""; @State private var username = ""; @State private var password = ""; @State private var confirm = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Administratorkonto einrichten").font(.title2.bold())
            Text("Einmalig auf deinem Mac. Ein vorhandenes Administratorkonto wird nicht geändert.").foregroundStyle(.secondary)
            TextField("Dein Name", text: $name)
            TextField("Benutzername", text: $username)
            SecureField("Passwort (mind. 12 Zeichen)", text: $password)
            SecureField("Passwort wiederholen", text: $confirm)
            if !model.error.isEmpty { Banner(text: model.error) }
            HStack {
                Button("Abbrechen") { dismiss() }
                Spacer()
                Button("Konto erstellen") {
                    Task {
                        await model.setup(name, username, password)
                        if model.error.isEmpty { dismiss() }
                    }
                }.buttonStyle(.borderedProminent).disabled(model.busy || name.isEmpty || username.count < 3 || password.count < 12 || password != confirm)
            }
        }.textFieldStyle(.roundedBorder).padding(25).frame(width: 440)
    }
}
struct AdminView: View {
    @ObservedObject var model: AdminModel
    @State private var selection: Section? = .overview
    @State private var query = ""
    @State private var pendingRevoke: Invite?
    @State private var inviteSheet = false
    @State private var managedTeacher: Teacher?
    var body: some View {
        NavigationSplitView {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Label("KlassenDeck", systemImage: "rectangle.stack.fill").font(.title2.bold())
                    Text("ADMIN KONSOLE").font(.caption2.weight(.semibold)).tracking(2).foregroundStyle(.secondary)
                }.padding(.horizontal, 12).padding(.top, 16)
                List(Section.allCases, selection: $selection) { item in Label(item.rawValue, systemImage: item.icon).tag(item) }.listStyle(.sidebar)
                VStack(alignment: .leading, spacing: 8) {
                    StatusIndicator(connected: model.connected, text: model.connection)
                    Divider()
                    Text(model.account?.name ?? "").font(.headline)
                    Text("Administrator").font(.caption).foregroundStyle(.secondary)
                    Button("Abmelden", systemImage: "rectangle.portrait.and.arrow.right") { Task { await model.logout() } }.disabled(model.busy)
                }.padding(12)
            }.navigationSplitViewColumnWidth(min: 205, ideal: 230, max: 280)
        } detail: {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text((selection ?? .overview).rawValue).font(.largeTitle.bold())
                        if let last = model.lastUpdate { Text("Aktualisiert " + last.formatted(date: .omitted, time: .shortened)).font(.caption).foregroundStyle(.secondary) }
                    }
                    Spacer()
                    if model.refreshing { ProgressView().controlSize(.small) }
                    Button("Aktualisieren", systemImage: "arrow.clockwise") { Task { await model.refresh() } }.disabled(model.refreshing)
                }
                if !model.error.isEmpty { Banner(text: model.error) }
                if !model.note.isEmpty { Banner(text: model.note, error: false) }
                switch selection ?? .overview {
                case .overview: overviewView
                case .teachers: teacherView
                case .invites: invitationView
                case .settings: serverView
                }
            }.padding(24).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }.sheet(isPresented: $inviteSheet, onDismiss: { model.createdLink = nil }) { InvitationForm(model: model) }
        .sheet(item: $managedTeacher) { teacher in TeacherAccessForm(model: model, teacher: teacher) }
        .confirmationDialog("Einladung zurückziehen?", isPresented: Binding(get: { pendingRevoke != nil }, set: { if !$0 { pendingRevoke = nil } }), titleVisibility: .visible) {
            Button("Einladung zurückziehen", role: .destructive) {
                if let invite = pendingRevoke { Task { await model.revoke(invite) } }; pendingRevoke = nil
            }
            Button("Abbrechen", role: .cancel) { pendingRevoke = nil }
        } message: { Text("Der Einladungslink wird dauerhaft ungültig.") }
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(30))
                guard !Task.isCancelled else { break }
                if !model.busy { await model.refresh() }
            }
        }
    }
    var overviewView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Hallo, " + (model.account?.name ?? "")).font(.title2.weight(.semibold))
                Text("Hier findest du den aktuellen Stand von KlassenDeck.").foregroundStyle(.secondary)
                if let o = model.overview {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 165), spacing: 12)], spacing: 12) {
                        Metric(name: "Lehrerkonten", value: String(o.teachers.count), icon: "person.2.fill", tint: .blue)
                        Metric(name: "Offene Einladungen", value: String(o.counts.open), icon: "envelope.badge", tint: .orange)
                        Metric(name: "Eingelöst", value: String(o.counts.redeemed), icon: "checkmark.seal.fill", tint: .green)
                        Metric(name: "Gültige Lehrersitzungen", value: String(o.activeTeacherSessions), icon: "lock.shield", tint: .purple)
                    }
                    HStack(spacing: 16) {
                        countLine("Aktiv", o.teachers.filter { $0.access_status == .active }.count, .green)
                        countLine("Eingeschränkt", o.teachers.filter { $0.access_status == .restricted }.count, .orange)
                        countLine("Gesperrt", o.teachers.filter { $0.access_status == .blocked }.count, .red)
                    }.padding(12).background(.quaternary, in: RoundedRectangle(cornerRadius: 10))
                    Text("Gültige Sitzungen sind keine Live-Anzeige online anwesender Personen.").font(.caption).foregroundStyle(.secondary)
                    GroupBox("Einladungsübersicht") {
                        VStack(alignment: .leading, spacing: 12) {
                            countLine("Offen", o.counts.open, .blue)
                            countLine("Eingelöst", o.counts.redeemed, .green)
                            countLine("Abgelaufen", o.counts.expired, .secondary)
                            countLine("Zurückgezogen", o.counts.revoked, .red)
                            Button("Neue Einladung", systemImage: "plus") { inviteSheet = true }.buttonStyle(.borderedProminent)
                        }.padding(10)
                    }
                } else { ContentUnavailableView("Keine Übersicht verfügbar", systemImage: "server.rack", description: Text("Aktualisiere die Verbindung zum Server.")) }
            }
        }
    }
    private func countLine(_ label: String, _ value: Int, _ tint: Color) -> some View {
        HStack { Circle().fill(tint).frame(width: 8, height: 8); Text(label); Spacer(); Text(String(value)).monospacedDigit().foregroundStyle(.secondary) }
    }
    var teacherView: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("Lehrkräfte suchen", text: $query).textFieldStyle(.roundedBorder)
            let rows = (model.overview?.teachers ?? []).filter { query.isEmpty || ($0.name + " " + $0.username).localizedCaseInsensitiveContains(query) }
            if rows.isEmpty { ContentUnavailableView("Keine Lehrkräfte gefunden", systemImage: "person.2", description: Text("Lehrkräfte erscheinen hier nach der Kontoeinrichtung.")) }
            else {
                Table(rows) {
                    TableColumn("Name", value: \.name)
                    TableColumn("Benutzername", value: \.username)
                    TableColumn("Status") { row in
                        Label(row.access_status.title, systemImage: row.access_status == .blocked ? "lock.fill" : "circle.fill")
                            .foregroundStyle(row.access_status.color)
                    }.width(min: 95, ideal: 120)
                    TableColumn("Sitzungen") { row in Text(String(row.valid_sessions)).monospacedDigit() }.width(min: 60, ideal: 70)
                    TableColumn("Aktion") { row in
                        Button("Verwalten") { model.error = ""; model.note = ""; managedTeacher = row }
                            .disabled(model.busy || model.refreshing)
                    }.width(min: 95, ideal: 110)
                }
            }
        }
    }
    var invitationView: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack { Text("Persönliche Einladungslinks verwalten").foregroundStyle(.secondary); Spacer(); Button("Neue Einladung", systemImage: "plus") { inviteSheet = true }.buttonStyle(.borderedProminent) }
            if model.invitations.isEmpty { ContentUnavailableView("Keine Einladungen", systemImage: "envelope", description: Text("Erstelle deine erste Einladung.")) }
            else {
                Table(model.invitations) {
                    TableColumn("Lehrkraft", value: \.recipient)
                    TableColumn("Status") { row in Text(row.statusText).foregroundStyle(row.color).fontWeight(.medium) }.width(min: 100, ideal: 120)
                    TableColumn("Gültig bis") { row in Text(dateText(row.expires_at)) }
                    TableColumn("Aktion") { row in
                        if row.status == "open" { Button("Zurückziehen") { pendingRevoke = row }.disabled(model.busy) }
                        else { Text("—").foregroundStyle(.secondary) }
                    }.width(min: 95, ideal: 115)
                }
            }
        }
    }
    var serverView: some View {
        VStack(alignment: .leading, spacing: 16) {
            GroupBox("Verbindung") {
                VStack(alignment: .leading, spacing: 15) {
                    StatusIndicator(connected: model.connected, text: model.connection)
                    Text(model.serverAddress).font(.body.monospaced()).textSelection(.enabled)
                    if let o = model.overview {
                        LabeledContent("Serverzeit", value: dateText(o.serverTime))
                        LabeledContent("Laufzeit", value: "\(o.uptimeSeconds / 3600) h \((o.uptimeSeconds % 3600) / 60) min")
                    }
                    Text("Eine Cloud-Adresse funktioniert unabhängig davon, ob dein Mac an ist.").font(.caption).foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity, alignment: .leading).padding(10)
            }
            if model.isLocal {
                GroupBox("Lokaler Entwicklungsserver") {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Projekt: " + model.project.path).font(.caption).textSelection(.enabled)
                        Button("Von dieser App gestarteten Server stoppen", role: .destructive) { model.stopLocal() }.disabled(!model.localRunning)
                        Text("Server, die im Terminal gestartet wurden, beendest du dort.").font(.caption).foregroundStyle(.secondary)
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(10)
                }
            }
            Text("Zum Wechseln der Serveradresse melde dich zuerst ab.").foregroundStyle(.secondary)
        }
    }
}
struct TeacherAccessForm: View {
    @ObservedObject var model: AdminModel
    let teacher: Teacher
    @Environment(\.dismiss) var dismiss
    @State private var status: AccessStatus
    @State private var reason: String
    @State private var confirmSessions = false
    init(model: AdminModel, teacher: Teacher) {
        self.model = model; self.teacher = teacher
        _status = State(initialValue: teacher.access_status)
        _reason = State(initialValue: teacher.access_reason)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 12) {
                Image(systemName: "person.crop.circle.fill").font(.system(size: 42)).foregroundStyle(.blue)
                VStack(alignment: .leading, spacing: 3) {
                    Text(teacher.name).font(.title2.bold())
                    Text(teacher.username).foregroundStyle(.secondary)
                }
                Spacer()
                Text(teacher.access_status.title).foregroundStyle(teacher.access_status.color).fontWeight(.semibold)
            }
            GroupBox("Kontozugriff") {
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Status", selection: $status) {
                        ForEach(AccessStatus.allCases) { item in Text(item.title).tag(item) }
                    }.pickerStyle(.segmented)
                    Text(status.explanation).font(.callout).foregroundStyle(.secondary)
                    if status != .active {
                        TextField("Optionaler Hinweis für die Lehrkraft", text: $reason, axis: .vertical)
                            .textFieldStyle(.roundedBorder).lineLimit(2...4)
                        Text("\(reason.count)/500 Zeichen").font(.caption).foregroundStyle(reason.count > 500 ? Color.red : Color.secondary)
                    }
                }.padding(8)
            }
            GroupBox("Sitzungen") {
                VStack(alignment: .leading, spacing: 8) {
                    Text("\(teacher.valid_sessions) gültige Sitzung(en)").font(.headline)
                    Text("Alle Sitzungen beenden, ohne das Konto dauerhaft zu sperren. Eine erneute Anmeldung ist möglich, wenn das Konto nicht gesperrt ist.").font(.caption).foregroundStyle(.secondary)
                    Button("Alle Sitzungen beenden", role: .destructive) { confirmSessions = true }.disabled(model.busy || model.refreshing)
                }.frame(maxWidth: .infinity, alignment: .leading).padding(8)
            }
            if !model.error.isEmpty { Banner(text: model.error) }
            HStack {
                Button("Abbrechen") { dismiss() }.disabled(model.busy)
                Spacer()
                Button("Änderungen speichern") {
                    Task { if await model.changeAccess(teacher, status, status == .active ? "" : reason) { dismiss() } }
                }.buttonStyle(.borderedProminent).disabled(model.busy || model.refreshing || (status != .active && reason.count > 500))
            }
        }.padding(24).frame(width: 520)
            .confirmationDialog("Alle Sitzungen beenden?", isPresented: $confirmSessions, titleVisibility: .visible) {
                Button("Sitzungen beenden", role: .destructive) {
                    Task { if await model.endSessions(teacher) { dismiss() } }
                }
                Button("Abbrechen", role: .cancel) {}
            }
    }
}
struct InvitationForm: View {
    @ObservedObject var model: AdminModel
    @Environment(\.dismiss) var dismiss
    @State private var recipient = ""
    @State private var date = Date().addingTimeInterval(7 * 86400)
    @State private var copied = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let created = model.createdLink {
                Label("Einladung erstellt", systemImage: "checkmark.circle.fill").font(.title2.bold()).foregroundStyle(.green)
                Text("Gültig bis " + dateText(created.expiresAt)).foregroundStyle(.secondary)
                Text(created.link).textSelection(.enabled).font(.callout.monospaced()).padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading).background(.quaternary, in: RoundedRectangle(cornerRadius: 10))
                Text("Der Link kann nur jetzt kopiert werden. Gib ihn selbst an die Lehrkraft weiter.").font(.callout).foregroundStyle(.secondary)
                HStack {
                    Button("Schließen") { dismiss() }
                    Spacer()
                    Button(copied ? "Kopiert" : "Link kopieren", systemImage: copied ? "checkmark" : "doc.on.doc") {
                        NSPasteboard.general.clearContents()
                        copied = NSPasteboard.general.setString(created.link, forType: .string)
                    }.buttonStyle(.borderedProminent)
                }
            } else {
                Text("Lehrkraft einladen").font(.title2.bold())
                TextField("Vor- und Nachname", text: $recipient).textFieldStyle(.roundedBorder)
                DatePicker("Gültig bis", selection: $date, in: Date().addingTimeInterval(60)...Date().addingTimeInterval(90 * 86400))
                Text("Der Link ist einmalig verwendbar.").foregroundStyle(.secondary)
                if !model.error.isEmpty { Banner(text: model.error) }
                HStack {
                    Button("Abbrechen") { dismiss() }.disabled(model.busy)
                    Spacer()
                    Button("Einladung erstellen") {
                        Task { await model.invite(recipient.trimmingCharacters(in: .whitespacesAndNewlines), date) }
                    }.buttonStyle(.borderedProminent).disabled(recipient.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || model.busy)
                }
            }
        }.padding(24).frame(width: 500)
    }
}

@main struct KlassenDeckAdminApp: App {
    @StateObject private var model = AdminModel()
    var body: some Scene {
        WindowGroup("KlassenDeck Verwaltung") {
            Group {
                if model.account != nil { AdminView(model: model) }
                else { LoginView(model: model).task { await model.check() } }
            }.frame(minWidth: 760, minHeight: 560)
        }.defaultSize(width: 1050, height: 720)
    }
}
