/**
 * GeoService - Hệ thống thông tin địa lý (GIS) cho HuGo Travel
 * Hỗ trợ tính khoảng cách Haversine, ước tính thời gian di chuyển
 * và nhóm cụm địa lý (Geographic Clustering) phục vụ sắp xếp lịch trình.
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export class GeoService {
  private static readonly EARTH_RADIUS_KM = 6371; // Bán kính Trái Đất (km)

  /**
   * Tính khoảng cách đường chim bay giữa 2 điểm tọa độ theo công thức Haversine
   * Lưu ý: Đây là khoảng cách đường chim bay (aerial distance), không phải khoảng cách đường bộ thực tế.
   */
  public static calculateHaversineDistance(
    point1: Coordinates,
    point2: Coordinates
  ): number {
    const toRad = (angle: number) => (angle * Math.PI) / 180;

    const lat1 = toRad(point1.latitude);
    const lon1 = toRad(point1.longitude);
    const lat2 = toRad(point2.latitude);
    const lon2 = toRad(point2.longitude);

    const dLat = lat2 - lat1;
    const dLon = lon2 - lon1;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceKm = this.EARTH_RADIUS_KM * c;

    return Number(distanceKm.toFixed(2));
  }

  /**
   * Ước tính thời gian di chuyển theo loại phương tiện dựa trên khoảng cách
   * @param distanceKm Khoảng cách (km)
   * @param mode Phương tiện ('car' | 'motorbike' | 'walking')
   * @returns Thời gian ước tính tính bằng phút
   */
  public static estimateTravelTimeMinutes(
    distanceKm: number,
    mode: 'car' | 'motorbike' | 'walking' = 'car'
  ): number {
    // Vận tốc trung bình trong đô thị / vùng du lịch Việt Nam
    let avgSpeedKmH = 30; // Ô tô di chuyển nội đô
    if (mode === 'motorbike') avgSpeedKmH = 35;
    if (mode === 'walking') avgSpeedKmH = 4.5;

    // Hệ số khúc khuỷu đường bộ thực tế so với đường chim bay (detour factor thông thường ~ 1.3 - 1.4)
    const detourFactor = 1.35;
    const actualRoadKm = distanceKm * detourFactor;

    const hours = actualRoadKm / avgSpeedKmH;
    const minutes = Math.ceil(hours * 60);

    return Math.max(5, minutes);
  }

  /**
   * Tìm điểm trung tâm (Centroid) của một tập hợp các tọa độ
   */
  public static calculateCentroid(points: Coordinates[]): Coordinates {
    if (points.length === 0) return { latitude: 16.0544, longitude: 108.2022 }; // Đà Nẵng fallback

    const sumLat = points.reduce((sum, p) => sum + p.latitude, 0);
    const sumLon = points.reduce((sum, p) => sum + p.longitude, 0);

    return {
      latitude: Number((sumLat / points.length).toFixed(6)),
      longitude: Number((sumLon / points.length).toFixed(6)),
    };
  }

  private static hasValidCoords(point: { latitude?: number | null; longitude?: number | null } | null | undefined): point is Coordinates {
    return (
      typeof point?.latitude === 'number' &&
      Number.isFinite(point.latitude) &&
      Math.abs(point.latitude) <= 90 &&
      typeof point?.longitude === 'number' &&
      Number.isFinite(point.longitude) &&
      Math.abs(point.longitude) <= 180 &&
      (point.latitude !== 0 || point.longitude !== 0)
    );
  }

  /**
   * Tổng quãng đường tuần tự của một lộ trình (km), tùy chọn xuất phát từ điểm neo (khách sạn).
   */
  public static calculatePathDistance<T extends { latitude?: number | null; longitude?: number | null }>(
    items: T[],
    anchor?: { latitude?: number | null; longitude?: number | null } | null
  ): number {
    let total = 0;
    let prev: Coordinates | undefined = this.hasValidCoords(anchor) ? anchor : undefined;
    for (const item of items) {
      if (this.hasValidCoords(item)) {
        if (prev) total += this.calculateHaversineDistance(prev, item);
        prev = item;
      }
    }
    return Number(total.toFixed(2));
  }

  /**
   * Tối ưu thứ tự các điểm tham quan trong 1 ngày theo thuật toán Nearest Neighbor + 2-opt mở
   * để tuyến đường đi theo một chiều liền mạch, hạn chế tối đa đi ngược/zig-zag.
   */
  public static optimizeDayRoute<T extends { latitude?: number | null; longitude?: number | null }>(
    items: T[],
    anchor?: { latitude?: number | null; longitude?: number | null } | null
  ): T[] {
    if (items.length <= 2) return [...items];

    const valid = items.filter((item) => this.hasValidCoords(item));
    const invalid = items.filter((item) => !this.hasValidCoords(item));
    if (valid.length <= 2) return [...valid, ...invalid];

    const hasAnchor = this.hasValidCoords(anchor);

    const buildNearestNeighbor = (startIdx: number): T[] => {
      const remaining = [...valid];
      const ordered: T[] = [remaining.splice(startIdx, 1)[0]];
      while (remaining.length > 0) {
        const last = ordered[ordered.length - 1];
        let bestIdx = 0;
        let minDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
          const d = this.calculateHaversineDistance(last as Coordinates, remaining[i] as Coordinates);
          if (d < minDist) {
            minDist = d;
            bestIdx = i;
          }
        }
        ordered.push(remaining.splice(bestIdx, 1)[0]);
      }
      return ordered;
    };

    const runTwoOpt = (route: T[]): T[] => {
      const best = [...route];
      let bestDist = this.calculatePathDistance(best, hasAnchor ? anchor : undefined);
      let improved = true;
      let rounds = 0;
      while (improved && rounds < 10) {
        improved = false;
        rounds++;
        for (let i = 0; i < best.length - 1; i++) {
          for (let j = i + 1; j < best.length; j++) {
            const candidate = [
              ...best.slice(0, i),
              ...best.slice(i, j + 1).reverse(),
              ...best.slice(j + 1),
            ];
            const candDist = this.calculatePathDistance(candidate, hasAnchor ? anchor : undefined);
            if (candDist + 0.01 < bestDist) {
              best.splice(0, best.length, ...candidate);
              bestDist = candDist;
              improved = true;
            }
          }
        }
      }
      return best;
    };

    // Thử nhiều điểm xuất phát (nếu có khách sạn thì ưu tiên điểm gần khách sạn nhất, đồng thời so sánh các đầu mút khác)
    const startIndices = hasAnchor
      ? (() => {
          const byAnchor = valid
            .map((p, idx) => ({ idx, d: this.calculateHaversineDistance(anchor as Coordinates, p as Coordinates) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, Math.min(3, valid.length))
            .map((x) => x.idx);
          return byAnchor;
        })()
      : valid.map((_, idx) => idx);

    let globalBest: T[] = [...valid];
    let globalBestDist = this.calculatePathDistance(globalBest, hasAnchor ? anchor : undefined);

    for (const startIdx of startIndices) {
      const candidate = runTwoOpt(buildNearestNeighbor(startIdx));
      const candDist = this.calculatePathDistance(candidate, hasAnchor ? anchor : undefined);
      if (candDist < globalBestDist) {
        globalBest = candidate;
        globalBestDist = candDist;
      }
    }

    return [...globalBest, ...invalid];
  }

  /**
   * Thuật toán Angular Corridor Sweep + Swap Refinement để phân cụm địa điểm theo ngày.
   * Mỗi ngày gom các điểm cùng hướng/cụm địa lý (tránh đi sáng hướng Đông, chiều hướng Tây),
   * sau đó sắp xếp lộ trình từng ngày bằng 2-opt TSP.
   */
  public static clusterPlacesIntoDays<T extends { latitude: number; longitude: number }>(
    items: T[],
    daysCount: number,
    anchor?: { latitude?: number | null; longitude?: number | null } | null
  ): T[][] {
    if (items.length === 0) return Array.from({ length: daysCount }, () => []);
    if (daysCount <= 1) return [this.optimizeDayRoute(items, anchor)];

    const validItems = items.filter((item) => this.hasValidCoords(item));
    const invalidItems = items.filter((item) => !this.hasValidCoords(item));

    const clusters: T[][] = Array.from({ length: daysCount }, () => []);

    if (validItems.length > 0) {
      // 1. Tính tâm cụm (centroid) và sắp xếp theo góc phương vị (polar angle) từ tâm
      // để chia thành các quạt/hướng địa lý liền mạch nhau
      const center = this.calculateCentroid(validItems);
      const withAngle = validItems.map((item) => ({
        item,
        angle: Math.atan2(item.latitude - center.latitude, item.longitude - center.longitude),
        distFromCenter: this.calculateHaversineDistance(center, item),
      }));
      withAngle.sort((a, b) => a.angle - b.angle || a.distFromCenter - b.distFromCenter);

      // Tìm khoảng hở góc lớn nhất để cắt ranh giới ngày đầu/ngày cuối thật tự nhiên
      let bestGapIdx = 0;
      let maxGap = -1;
      for (let i = 0; i < withAngle.length; i++) {
        const curr = withAngle[i].angle;
        const next = withAngle[(i + 1) % withAngle.length].angle;
        const gap = i === withAngle.length - 1 ? next + 2 * Math.PI - curr : next - curr;
        if (gap > maxGap) {
          maxGap = gap;
          bestGapIdx = (i + 1) % withAngle.length;
        }
      }
      const rotated = [
        ...withAngle.slice(bestGapIdx),
        ...withAngle.slice(0, bestGapIdx),
      ].map((x) => x.item);

      // 2. Chia đều các điểm liên tiếp theo hướng vào từng ngày
      const baseSize = Math.floor(rotated.length / daysCount);
      const remainder = rotated.length % daysCount;
      let cursor = 0;
      for (let d = 0; d < daysCount; d++) {
        const size = baseSize + (d < remainder ? 1 : 0);
        clusters[d] = rotated.slice(cursor, cursor + size);
        cursor += size;
      }

      // 3. Tinh chỉnh bằng hoán đổi (Swap Refinement): nếu đổi 2 điểm giữa 2 ngày làm giảm tổng độ phân tán cụm thì đổi
      const clusterCompactness = (cluster: T[]): number => {
        if (cluster.length <= 1) return 0;
        const c = this.calculateCentroid(cluster);
        return cluster.reduce((sum, p) => sum + this.calculateHaversineDistance(c, p), 0);
      };

      for (let iter = 0; iter < 4; iter++) {
        let swapped = false;
        for (let d1 = 0; d1 < daysCount; d1++) {
          for (let d2 = d1 + 1; d2 < daysCount; d2++) {
            const c1 = clusters[d1];
            const c2 = clusters[d2];
            if (!c1.length || !c2.length) continue;

            for (let i = 0; i < c1.length; i++) {
              for (let j = 0; j < c2.length; j++) {
                const beforeScore = clusterCompactness(c1) + clusterCompactness(c2);
                const tmp = c1[i];
                c1[i] = c2[j];
                c2[j] = tmp;
                const afterScore = clusterCompactness(c1) + clusterCompactness(c2);
                if (afterScore + 0.05 < beforeScore) {
                  swapped = true;
                } else {
                  c2[j] = c1[i];
                  c1[i] = tmp;
                }
              }
            }
          }
        }
        if (!swapped) break;
      }

      // 4. Sắp xếp các ngày sao cho ngày gần khách sạn/trung tâm nhất đi trước (thuận tiện ngày đầu nhận phòng)
      const refPoint = this.hasValidCoords(anchor) ? anchor : center;
      clusters.sort((a, b) => {
        if (!a.length && !b.length) return 0;
        if (!a.length) return 1;
        if (!b.length) return -1;
        const ca = this.calculateCentroid(a);
        const cb = this.calculateCentroid(b);
        return (
          this.calculateHaversineDistance(refPoint, ca) -
          this.calculateHaversineDistance(refPoint, cb)
        );
      });
    }

    // Phân bổ các điểm thiếu tọa độ đều vào các ngày ít điểm nhất
    for (const item of invalidItems) {
      let minIdx = 0;
      for (let d = 1; d < daysCount; d++) {
        if (clusters[d].length < clusters[minIdx].length) minIdx = d;
      }
      clusters[minIdx].push(item);
    }

    // 5. Tối ưu thứ tự di chuyển trong từng ngày (Nearest Neighbor + 2-opt)
    return clusters.map((cluster) => this.optimizeDayRoute(cluster, anchor));
  }
}
