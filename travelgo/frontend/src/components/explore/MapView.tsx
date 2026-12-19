import React, { useEffect, useRef } from 'react';
import { addPin, createMap, type Marker } from '../maps/baseMap';
import { Place } from '../../types';
import { placeMarker, placePopup } from '../../utils/mapPopup';
import { GoogleMap } from '../maps/GoogleMap';
import { googleMapsSelected } from '../../utils/googleMapsLoader';
import '../../styles/hg-catalog.css';

interface MapViewProps {
  places: Place[];
  selectedPlace: Place | null;
  onSelectPlace: (place: Place) => void;
}

export const MapView: React.FC<MapViewProps> = props => googleMapsSelected()
  ? <GoogleMap points={props.places.map(p=>({id:p.id,name:p.name,latitude:p.latitude,longitude:p.longitude}))} selectedId={props.selectedPlace?.id} onSelect={id=>{const place=props.places.find(p=>p.id===id);if(place)props.onSelectPlace(place);}} height={700}/>
  : <LegacyMapView {...props}/>;
const LegacyMapView: React.FC<MapViewProps> = ({ places, selectedPlace, onSelectPlace }) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<ReturnType<typeof createMap> | null>(null);
  const markersRef = useRef<{ [id: string]: Marker }>({});

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Nền bản đồ tự host (Protomaps), dùng chung với khung chat: xem components/maps/baseMap.ts.
    const map = createMap(mapContainerRef.current, { lat: 16.0544, lon: 108.2022 }, 6);

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Update Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Clear existing markers
    Object.values(markersRef.current).forEach((m) => m.remove());
    markersRef.current = {};

    places.forEach((place) => {
      if (!place.latitude || !place.longitude) return;

      const isSelected = selectedPlace?.id === place.id;
      const categoryColor =
        place.category === 'hotel'
          ? 'bg-indigo-600'
          : place.category === 'restaurant'
          ? 'bg-amber-500'
          : 'bg-teal-600';

      markersRef.current[place.id] = addPin(map, place.latitude, place.longitude, placeMarker(place.rating, categoryColor, isSelected), {
        className: 'custom-leaflet-marker', popup: placePopup(place), onClick: () => onSelectPlace(place),
      });
    });
  }, [places, selectedPlace, onSelectPlace]);

  // Fly to selected place when changed
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedPlace) return;

    map.flyTo({ center: [selectedPlace.longitude, selectedPlace.latitude], zoom: 11, duration: 1200 });

    const marker = markersRef.current[selectedPlace.id];
    if (marker && !marker.getPopup()?.isOpen()) {
      marker.togglePopup();
    }
  }, [selectedPlace]);

  return (
    <div className="hg-cat-map">
      <div ref={mapContainerRef} className="hg-cat-map__canvas" />

      {/* Chú thích màu marker (màu marker giữ nguyên theo logic bản đồ) */}
      <div className="hg-cat-map__legend" aria-label="Chú thích bản đồ">
        <span><i className="bg-teal-600" aria-hidden="true" />Tour / Điểm đến</span>
        <span><i className="bg-indigo-600" aria-hidden="true" />Khách sạn</span>
        <span><i className="bg-amber-500" aria-hidden="true" />Nhà hàng</span>
      </div>
    </div>
  );
};
