#!/usr/bin/env node
// Ships the backend manifest into the built archive.
//
// The deploy/release pipeline reads the backend contract manifest
// (shipsite.backend-manifest.v1) from the built archive to bind the declared
// secrets to the Worker. The manifest is approved at the repo root
// (backend-manifest.json, produced verbatim by the backend contract run), but
// nothing copied it into dist/, so the production archive shipped without it
// and the release stayed manifest_missing with the payment keys unbound.
//
// This step copies the manifest byte-for-byte into the archive after the
// build. No site behavior changes: it only makes the contract ship.
import { copyFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const source = resolve(root, "backend-manifest.json");
const distRoot = resolve(root, process.argv[2] ?? "dist");

const body = await readFile(source, "utf8");
const manifest = JSON.parse(body);
if (manifest.contract !== "shipsite.backend-manifest.v1") {
  throw new Error(`backend_manifest_bad_contract: ${manifest.contract}`);
}
if (!Array.isArray(manifest.secretNames) || manifest.secretNames.length === 0) {
  throw new Error("backend_manifest_no_secret_names");
}
if (manifest.backendMode !== "WORKER_REQUIRED" && manifest.backendMode !== "STATIC_ONLY") {
  throw new Error(`backend_manifest_bad_mode: ${manifest.backendMode}`);
}

await copyFile(source, resolve(distRoot, "backend-manifest.json"));
console.log(
  `ship-backend-manifest: copied backend-manifest.json into ${process.argv[2] ?? "dist"}/ ` +
    `(${Buffer.byteLength(body)} bytes, ${manifest.secretNames.length} secrets declared)`,
);
