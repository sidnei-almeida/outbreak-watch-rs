// The state's map as SVG paths, drawn once: municipalities, health regions and the outline share the same borders.
// Usage: npm run map    (after pipeline.sources and pipeline.places)
import { readFileSync, writeFileSync } from "node:fs";
import { geoIdentity, geoPath } from "d3-geo";
import { merge, mesh, feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";

const raw = "../data/raw/places";
const borders = JSON.parse(readFileSync(`${raw}/borders-mid.geojson`, "utf8"));
const region = Object.fromEntries(
  readFileSync("../data/clean/regions.csv", "utf8").trim().split("\n").slice(1).map((line) => line.split(",").map(Number)),
);
// Projected by hand, on a plane. On a sphere, borders drawn in this order would mean everything but the municipality.
const flat = (ring) => ring.map(([lon, lat]) => [lon, (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI]);
for (const f of borders.features) {
  f.id = Math.floor(Number(f.properties.codarea) / 10);
  const { type, coordinates } = f.geometry;
  f.geometry.coordinates = type === "Polygon" ? coordinates.map(flat) : coordinates.map((polygon) => polygon.map(flat));
}

let map = presimplify(topology({ places: borders }, 1e5));
map = simplify(map, quantile(map, 0.3));
const size = [1000, 960];
const projection = geoIdentity().reflectY(true).fitExtent([[8, 8], [size[0] - 8, size[1] - 8]], feature(map, map.objects.places));
const path = geoPath(projection).digits(1);
const shapes = map.objects.places.geometries;
const regions = [...new Set(Object.values(region))].sort();

const out = {
  size,
  places: Object.fromEntries(shapes.map((g) => [g.id, path(feature(map, g))])),
  regions: Object.fromEntries(regions.map((id) => [id, path(merge(map, shapes.filter((g) => region[g.id] === id)))])),
  regionLines: path(mesh(map, map.objects.places, (a, b) => a !== b && region[a.id] !== region[b.id])),
  outline: path(mesh(map, map.objects.places, (a, b) => a === b)),
};
if (Object.keys(out.places).length !== 497 || regions.length !== 30) throw new Error("the map is incomplete");
writeFileSync("src/data/map.json", JSON.stringify(out));
console.log(`${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
