import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_polygon_editor/polygon_editor.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import 'package:flutter_application_1/services/api_client.dart';

class AdminZoneMapEditorScreen extends StatefulWidget {
  const AdminZoneMapEditorScreen({
    super.key,
    required this.storeId,
    required this.storeName,
    required this.zoneName,
    required this.latitude,
    required this.longitude,
    this.initialPolygon,
  });

  final String storeId;
  final String storeName;
  final String zoneName;
  final double? latitude;
  final double? longitude;
  final Map<String, dynamic>? initialPolygon;

  @override
  State<AdminZoneMapEditorScreen> createState() =>
      _AdminZoneMapEditorScreenState();
}

class _AdminZoneMapEditorScreenState extends State<AdminZoneMapEditorScreen> {
  static const _tileUrl = String.fromEnvironment(
    'MAP_TILE_URL',
    defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  );
  late final TextEditingController _zoneName;
  late final TextEditingController _latitude;
  late final TextEditingController _longitude;
  late final MapController _mapController;
  late final PolygonEditorController _polygonController;
  bool _savingPin = false;
  bool _savingDraft = false;
  double? _pinLat;
  double? _pinLon;

  @override
  void initState() {
    super.initState();
    _pinLat = widget.latitude;
    _pinLon = widget.longitude;
    _zoneName = TextEditingController(text: widget.zoneName);
    _latitude = TextEditingController(text: _pinLat?.toString() ?? '');
    _longitude = TextEditingController(text: _pinLon?.toString() ?? '');
    _mapController = MapController();
    _polygonController = PolygonEditorController();
    _polygonController.addListener(_onPolygonChanged);
    _loadPolygon(widget.initialPolygon);
  }

  void _loadPolygon(Map<String, dynamic>? polygon) {
    final coordinates = polygon?['coordinates'];
    if (polygon?['type'] != 'Polygon' ||
        coordinates is! List ||
        coordinates.isEmpty) {
      return;
    }
    final ring = coordinates.first;
    if (ring is! List || ring.length < 4) return;
    final points = <LatLng>[];
    for (final item in ring) {
      if (item is! List || item.length < 2) return;
      final lon = (item[0] as num).toDouble();
      final lat = (item[1] as num).toDouble();
      points.add(LatLng(lat, lon));
    }
    if (points.first == points.last) points.removeLast();
    _polygonController.setPoints(points);
  }

  void _onPolygonChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _polygonController.removeListener(_onPolygonChanged);
    _polygonController.dispose();
    _mapController.dispose();
    _zoneName.dispose();
    _latitude.dispose();
    _longitude.dispose();
    super.dispose();
  }

  Future<void> _savePin() async {
    final lat = double.tryParse(_latitude.text.trim());
    final lon = double.tryParse(_longitude.text.trim());
    if (lat == null ||
        lon == null ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180) {
      _notice(
        'Enter the owner-approved latitude and longitude for this store.',
      );
      return;
    }
    setState(() => _savingPin = true);
    try {
      await context.read<ApiClient>().request(
        'PATCH',
        '/admin/stores/${widget.storeId}/pin',
        body: {'latitude': lat, 'longitude': lon},
      );
      setState(() {
        _pinLat = lat;
        _pinLon = lon;
      });
      _mapController.move(LatLng(lat, lon), 15);
    } on ApiException catch (error) {
      _notice(error.message);
    } finally {
      if (mounted) setState(() => _savingPin = false);
    }
  }

  Future<void> _saveDraft() async {
    final pinLat = _pinLat;
    final pinLon = _pinLon;
    final points = _polygonController.points;
    if (pinLat == null || pinLon == null) {
      _notice('Save the approved store pin before drawing its delivery area.');
      return;
    }
    if (points.length < 3) {
      _notice('Add at least three boundary points on the map.');
      return;
    }
    if (_zoneName.text.trim().length < 2) {
      _notice('Enter a boundary name.');
      return;
    }
    final ring = points
        .map((point) => [point.longitude, point.latitude])
        .toList();
    ring.add(ring.first);
    setState(() => _savingDraft = true);
    try {
      await context.read<ApiClient>().request(
        'PUT',
        '/admin/service-areas/${widget.storeId}',
        body: {
          'name': _zoneName.text.trim(),
          'polygon': {
            'type': 'Polygon',
            'coordinates': [ring],
          },
        },
      );
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (error) {
      _notice(error.message);
    } finally {
      if (mounted) setState(() => _savingDraft = false);
    }
  }

  void _notice(String text) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  @override
  Widget build(BuildContext context) {
    final center = _pinLat == null || _pinLon == null
        ? null
        : LatLng(_pinLat!, _pinLon!);
    return Scaffold(
      appBar: AppBar(title: Text('Map boundary · ${widget.storeName}')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Column(
              children: [
                TextField(
                  controller: _zoneName,
                  decoration: const InputDecoration(
                    labelText: 'Service area name',
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _latitude,
                        keyboardType: const TextInputType.numberWithOptions(
                          decimal: true,
                          signed: true,
                        ),
                        decoration: const InputDecoration(
                          labelText: 'Owner-approved store latitude',
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextField(
                        controller: _longitude,
                        keyboardType: const TextInputType.numberWithOptions(
                          decimal: true,
                          signed: true,
                        ),
                        decoration: const InputDecoration(
                          labelText: 'Owner-approved store longitude',
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filledTonal(
                      onPressed: _savingPin ? null : _savePin,
                      icon: _savingPin
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.my_location),
                      tooltip: 'Save pin and center map',
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Long-press the map to add a vertex. Drag points to adjust. The area remains a draft until a Super Admin publishes it.',
                      ),
                    ),
                    Text('${_polygonController.points.length} points'),
                  ],
                ),
              ],
            ),
          ),
          Expanded(
            child: center == null
                ? const Center(
                    child: Text(
                      'Enter and save the owner-approved store pin to open the map.',
                    ),
                  )
                : FlutterMap(
                    mapController: _mapController,
                    options: MapOptions(
                      initialCenter: center,
                      initialZoom: 15,
                      minZoom: 3,
                      maxZoom: 19,
                      onLongPress: (_, point) =>
                          _polygonController.addPoint(point),
                    ),
                    children: [
                      TileLayer(
                        urlTemplate: _tileUrl,
                        userAgentPackageName: 'com.freshcart.app',
                      ),
                      PolygonEditor(
                        controller: _polygonController,
                        style: PolygonEditorStyle(
                          borderColor: Theme.of(context).colorScheme.primary,
                          fillColor: Theme.of(
                            context,
                          ).colorScheme.primary.withValues(alpha: 0.2),
                          borderWidth: 3,
                        ),
                      ),
                      MarkerLayer(
                        markers: [
                          Marker(
                            point: center,
                            width: 36,
                            height: 36,
                            child: const Icon(
                              Icons.store,
                              color: Colors.deepOrange,
                              size: 32,
                            ),
                          ),
                        ],
                      ),
                      ExpandableAttributionLayer(
                        expandedBuilder: (context) => const Padding(
                          padding: EdgeInsets.all(8),
                          child: Text('© OpenStreetMap contributors'),
                        ),
                      ),
                    ],
                  ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Row(
                children: [
                  TextButton.icon(
                    onPressed: _polygonController.points.isEmpty
                        ? null
                        : _polygonController.removeLast,
                    icon: const Icon(Icons.undo),
                    label: const Text('Undo point'),
                  ),
                  TextButton.icon(
                    onPressed: _polygonController.points.isEmpty
                        ? null
                        : _polygonController.clear,
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('Clear draft'),
                  ),
                  const Spacer(),
                  FilledButton.icon(
                    onPressed: _savingDraft ? null : _saveDraft,
                    icon: _savingDraft
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.save_outlined),
                    label: const Text('Save draft'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
