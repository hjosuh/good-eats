import ExpoModulesCore
import MapKit

/// Apple Maps search for the iPhone app. It knows places OpenStreetMap is missing, and it ranks the places a
/// person could mean as they type. Results stay plain dictionaries; lib/places.ts validates and ranks them.
public final class PlaceSearchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlaceSearch")

    AsyncFunction("search") { (query: String, lat: Double?, lng: Double?, limit: Int) async -> [[String: Any]] in
      let near = lat.flatMap { lat in lng.map { CLLocationCoordinate2D(latitude: lat, longitude: $0) } }
      let spots = await PlaceSearcher.shared.search(query, near: near, limit: limit)
      return spots.map(\.dictionary)
    }

    AsyncFunction("nearby") {
      (south: Double, west: Double, north: Double, east: Double, limit: Int) async throws -> [[String: Any]] in
      let box = Box(south: south, west: west, north: north, east: east)
      return try await PlaceSearcher.shared.nearby(box, limit: limit).map(\.dictionary)
    }

    AsyncFunction("showPlaceCard") { (id: String?, name: String, lat: Double, lng: Double) async -> Bool in
      guard #available(iOS 18.0, *) else { return false }
      let utilities = self.appContext?.utilities
      let point = CLLocationCoordinate2D(latitude: lat, longitude: lng)
      return await PlaceCards.shared.show(id: id, name: name, at: point) { utilities?.currentViewController() }
    }
  }
}

internal final class SpotsUnavailableException: Exception, @unchecked Sendable {
  override var reason: String {
    "spots are unavailable right now."
  }
}

internal struct Box {
  let south: Double
  let west: Double
  let north: Double
  let east: Double

  var latSpan: Double { north - south }
  /// Boxes that cross the antimeridian have east < west.
  var lngSpan: Double { east >= west ? east - west : east - west + 360 }
  var center: CLLocationCoordinate2D {
    var lng = west + lngSpan / 2
    if lng > 180 { lng -= 360 }
    return CLLocationCoordinate2D(latitude: (north + south) / 2, longitude: lng)
  }
  /// The widest side in degrees of latitude, so a box is as wide on the ground at any latitude.
  var widest: Double { max(latSpan, lngSpan * cos(center.latitude * .pi / 180)) }

  func contains(_ point: CLLocationCoordinate2D) -> Bool {
    guard point.latitude >= south, point.latitude <= north else { return false }
    return east >= west
      ? point.longitude >= west && point.longitude <= east
      : point.longitude >= west || point.longitude <= east
  }
}

internal struct Spot {
  let name: String
  let street: String?
  let city: String?
  let state: String?
  let country: String?
  let lat: Double
  let lng: Double
  /// Apple's stable id for a place (iOS 18 and later).
  let id: String?
  /// "MKPOICategoryRestaurant" and the like, for points of interest.
  let category: String?
  /// How wide a map should be to show the place, in degrees.
  let span: Double?
  let phone: String?
  let url: String?

  init?(_ item: MKMapItem) {
    let placemark = item.placemark
    let coordinate = placemark.coordinate
    let name = (item.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty, CLLocationCoordinate2DIsValid(coordinate) else { return nil }
    func part(_ value: String?) -> String? {
      let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      return trimmed.isEmpty ? nil : trimmed
    }
    self.name = name
    if let road = part(placemark.thoroughfare) {
      street = part(placemark.subThoroughfare).map { "\($0) \(road)" } ?? road
    } else {
      street = nil
    }
    city = part(placemark.locality) ?? part(placemark.subAdministrativeArea)
    state = part(placemark.administrativeArea)
    country = part(placemark.country)
    lat = coordinate.latitude
    lng = coordinate.longitude
    if #available(iOS 18.0, *) {
      id = item.identifier?.rawValue
    } else {
      id = nil
    }
    category = item.pointOfInterestCategory?.rawValue
    phone = part(item.phoneNumber)
    url = item.url?.absoluteString
    if let region = placemark.region as? CLCircularRegion, region.radius > 0 {
      span = region.radius * 2 / 111_000
    } else {
      span = nil
    }
  }

  var key: String {
    id ?? String(format: "%@|%.4f|%.4f", name.lowercased(), lat, lng)
  }

  var dictionary: [String: Any] {
    var result: [String: Any] = ["name": name, "lat": lat, "lng": lng]
    result["street"] = street
    result["city"] = city
    result["state"] = state
    result["country"] = country
    result["id"] = id
    result["category"] = category
    result["span"] = span
    result["phone"] = phone
    result["url"] = url
    return result
  }
}

/// Apple's own card for a place (photos, rating, hours, phone and website), shown over the app.
@available(iOS 18.0, *)
@MainActor
internal final class PlaceCards: NSObject, MKMapItemDetailViewControllerDelegate {
  static let shared = PlaceCards()

  /// A place found by name may sit this far from where the map pinned it and still be the same place.
  private static let samePlaceMeters: CLLocationDistance = 250
  private var opening = false

  /// Finds the place by Apple's id, else by name right where it is, and shows its card. False when Apple
  /// doesn't know the place, so the app can open a maps app instead.
  func show(
    id: String?, name: String, at point: CLLocationCoordinate2D, presenter: () -> UIViewController?
  ) async -> Bool {
    guard !opening else { return true }
    opening = true
    defer { opening = false }
    guard let item = await find(id: id, name: name, at: point), let presenter = presenter() else { return false }
    if presenter is MKMapItemDetailViewController { return true }
    // The app's map is covered by the card, so the card shows its own.
    let card = MKMapItemDetailViewController(mapItem: item, displaysMap: true)
    card.delegate = self
    presenter.present(card, animated: true)
    return true
  }

  func mapItemDetailViewControllerDidFinish(_ detailViewController: MKMapItemDetailViewController) {
    detailViewController.dismiss(animated: true)
  }

  private func find(id: String?, name: String, at point: CLLocationCoordinate2D) async -> MKMapItem? {
    if let id, let identifier = MKMapItem.Identifier(rawValue: id),
      let item = try? await MKMapItemRequest(mapItemIdentifier: identifier).mapItem
    {
      return item
    }
    let request = MKLocalSearch.Request()
    request.naturalLanguageQuery = name
    request.resultTypes = [.pointOfInterest]
    request.region = MKCoordinateRegion(center: point, latitudinalMeters: 1_000, longitudinalMeters: 1_000)
    guard let items = try? await MKLocalSearch(request: request).start().mapItems else { return nil }
    let spot = CLLocation(latitude: point.latitude, longitude: point.longitude)
    return items
      .map { item -> (MKMapItem, CLLocationDistance) in
        let at = item.placemark.coordinate
        return (item, CLLocation(latitude: at.latitude, longitude: at.longitude).distance(from: spot))
      }
      .filter { $0.1 <= Self.samePlaceMeters }
      .min { $0.1 < $1.1 }?
      .0
  }
}

/// Runs once and remembers it, so a timeout and a late answer can't both resume the same continuation.
private final class Once {
  var done = false
}

/// One run of Apple's search-as-you-type completer, which finds places (and addresses) by any part of their name.
private final class CompleterRun: NSObject, MKLocalSearchCompleterDelegate {
  private let completer = MKLocalSearchCompleter()
  private var continuation: CheckedContinuation<[MKLocalSearchCompletion], Never>?

  @MainActor
  func run(_ query: String, region: MKCoordinateRegion?, timeout: TimeInterval) async -> [MKLocalSearchCompletion] {
    await withCheckedContinuation { continuation in
      self.continuation = continuation
      completer.delegate = self
      completer.resultTypes = [.pointOfInterest, .address]
      if let region {
        completer.region = region
      }
      completer.queryFragment = query
      DispatchQueue.main.asyncAfter(deadline: .now() + timeout) {
        self.finish([])
      }
    }
  }

  private func finish(_ results: [MKLocalSearchCompletion]) {
    guard let continuation else { return }
    self.continuation = nil
    completer.delegate = nil
    completer.cancel()
    continuation.resume(returning: results)
  }

  func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
    finish(completer.results)
  }

  func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
    finish([])
  }
}

@MainActor
internal final class PlaceSearcher {
  static let shared = PlaceSearcher()

  /// Around the person: wide enough for the next town over, while a place farther off still turns up.
  private static let nearbySpan = 0.6
  private static let completerTimeout: TimeInterval = 2.5
  private static let searchTimeout: TimeInterval = 3.5
  /// Apple returns at most this many points of interest per request, bunched around the middle of the region.
  private static let gridCell = 0.02
  private static let maxGrid = 3
  /// Natural-language searches spread over a large region better than a points-of-interest request does.
  private static let areaQueries = ["restaurants", "food", "coffee", "bar"]
  private static let cacheLimit = 300

  private var resolved: [String: [Spot]] = [:]

  /// Places people go to eat or drink; food markets are mostly groceries and corner stores.
  private static var foodFilter: MKPointOfInterestFilter {
    var categories: [MKPointOfInterestCategory] = [.restaurant, .cafe, .bakery, .brewery, .winery, .nightlife]
    if #available(iOS 18.0, *) {
      categories.append(.distillery)
    }
    return MKPointOfInterestFilter(including: categories)
  }

  func search(_ query: String, near: CLLocationCoordinate2D?, limit: Int) async -> [Spot] {
    let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !term.isEmpty else { return [] }
    let region = near.map {
      MKCoordinateRegion(
        center: $0,
        span: MKCoordinateSpan(latitudeDelta: Self.nearbySpan, longitudeDelta: Self.nearbySpan)
      )
    }
    let completions = await CompleterRun().run(term, region: region, timeout: Self.completerTimeout)
    let top = Array(completions.prefix(min(max(limit, 1), 8)))
    var spots: [Spot] = []
    if !top.isEmpty {
      let found = await withTaskGroup(of: (Int, [Spot]).self) { group in
        for (index, completion) in top.enumerated() {
          group.addTask { @MainActor in (index, await self.resolve(completion)) }
        }
        var all: [(Int, [Spot])] = []
        for await result in group {
          all.append(result)
        }
        return all
      }
      spots = found.sorted { $0.0 < $1.0 }.flatMap(\.1)
    }
    if spots.isEmpty {
      // The completer found nothing (or timed out): ask the full search once instead.
      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = term
      request.resultTypes = [.pointOfInterest, .address]
      if let region {
        request.region = region
      }
      spots = (await run(MKLocalSearch(request: request)) ?? []).prefix(max(limit, 1)).compactMap(Spot.init)
    }
    var seen = Set<String>()
    return spots.filter { seen.insert($0.key).inserted }
  }

  /// Places to eat and drink inside a map region, nearest the middle first.
  func nearby(_ box: Box, limit: Int) async throws -> [Spot] {
    var searches: [MKLocalSearch] = []
    let center = box.center
    if box.widest <= Self.gridCell * Double(Self.maxGrid) {
      // A grid of small requests, since each one only fills in around its own middle.
      let cells = min(Self.maxGrid, max(1, Int((box.widest / Self.gridCell).rounded(.up))))
      let latStep = box.latSpan / Double(cells)
      let lngStep = box.lngSpan / Double(cells)
      for row in 0..<cells {
        for column in 0..<cells {
          var lng = box.west + lngStep * (Double(column) + 0.5)
          if lng > 180 { lng -= 360 }
          let cell = MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: box.south + latStep * (Double(row) + 0.5), longitude: lng),
            span: MKCoordinateSpan(latitudeDelta: latStep, longitudeDelta: lngStep)
          )
          let request = MKLocalPointsOfInterestRequest(coordinateRegion: cell)
          request.pointOfInterestFilter = Self.foodFilter
          searches.append(MKLocalSearch(request: request))
        }
      }
    } else {
      let region = MKCoordinateRegion(
        center: center,
        span: MKCoordinateSpan(latitudeDelta: box.latSpan, longitudeDelta: box.lngSpan)
      )
      for query in Self.areaQueries {
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = query
        request.region = region
        request.resultTypes = [.pointOfInterest]
        request.pointOfInterestFilter = Self.foodFilter
        if #available(iOS 18.0, *) {
          request.regionPriority = .required
        }
        searches.append(MKLocalSearch(request: request))
      }
      let middle = MKLocalPointsOfInterestRequest(
        coordinateRegion: MKCoordinateRegion(
          center: center,
          span: MKCoordinateSpan(latitudeDelta: Self.gridCell, longitudeDelta: Self.gridCell)
        )
      )
      middle.pointOfInterestFilter = Self.foodFilter
      searches.append(MKLocalSearch(request: middle))
    }

    let results = await withTaskGroup(of: [MKMapItem]?.self) { group in
      for search in searches {
        group.addTask { @MainActor in await self.run(search) }
      }
      var all: [[MKMapItem]?] = []
      for await result in group {
        all.append(result)
      }
      return all
    }
    if results.allSatisfy({ $0 == nil }) {
      throw SpotsUnavailableException()
    }

    var seen = Set<String>()
    let middle = CLLocation(latitude: center.latitude, longitude: center.longitude)
    return results
      .compactMap { $0 }
      .flatMap { $0 }
      .compactMap(Spot.init)
      .filter { box.contains(CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng)) && seen.insert($0.key).inserted }
      .map { ($0, CLLocation(latitude: $0.lat, longitude: $0.lng).distance(from: middle)) }
      .sorted { $0.1 < $1.1 }
      .prefix(max(limit, 1))
      .map(\.0)
  }

  /// A completion only names a place; looking it up gives its coordinates. Each lookup is remembered, since
  /// Apple limits how many searches an app may run a minute and people retype the same names.
  private func resolve(_ completion: MKLocalSearchCompletion) async -> [Spot] {
    let key = "\(completion.title)|\(completion.subtitle)"
    if let cached = resolved[key] {
      return cached
    }
    guard let items = await run(MKLocalSearch(request: MKLocalSearch.Request(completion: completion))) else {
      return []
    }
    // A place resolves to itself; a suggested search ("pizza nearby") to a few of its best places.
    let spots = Array(items.prefix(3).compactMap(Spot.init))
    if resolved.count >= Self.cacheLimit {
      resolved.removeAll()
    }
    resolved[key] = spots
    return spots
  }

  /// The search's places, or nil when it failed or took too long.
  private func run(_ search: MKLocalSearch) async -> [MKMapItem]? {
    await withCheckedContinuation { continuation in
      let once = Once()
      let finish: ([MKMapItem]?) -> Void = { items in
        guard !once.done else { return }
        once.done = true
        continuation.resume(returning: items)
      }
      DispatchQueue.main.asyncAfter(deadline: .now() + Self.searchTimeout) {
        search.cancel()
        finish(nil)
      }
      search.start { response, error in
        if let response {
          finish(response.mapItems)
        } else if let error = error as? MKError, error.code == .placemarkNotFound {
          finish([])
        } else {
          finish(nil)
        }
      }
    }
  }
}
