import "./foundry.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeBar } from "../scripts/core/placement.mjs";

const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });

function setWindow(width, height, sidebar=340) {
  globalThis.window = { innerWidth: width, innerHeight: height };
  const rects = {
    "#sidebar": rect(width - sidebar, 0, width, height), "#scene-controls": rect(16, 0, 90, 300),
    "#players-active": rect(16, height - 100, 200, height - 10),
    "#chat-message": sidebar > 100 ? rect(width - sidebar + 40, height - 160, width - 10, height - 20) : rect(width - 380, height - 80, width - 60, height - 20)
  };
  document.querySelector = s => rects[s] ? { getBoundingClientRect: () => rects[s] } : null;
  document.querySelectorAll = () => [];
  document.getElementById = () => null;
}

for ( const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440]] ) {
  for ( const sidebar of [50, 340] ) for ( const size of [420, 700, 1000, 1400] ) {
    test(`${size}px bar in ${width}x${height}, sidebar ${sidebar}`, () => {
      setWindow(width, height, sidebar);
      for ( const mode of ["bottom", "top"] ) {
        const { left, top=0, bottom=0, fit } = placeBar(mode, size);
        assert.ok(left >= 0 && (left + (size * fit) <= width - sidebar), `horizontal: ${left}, ${size * fit}`);
        assert.ok(top >= 0 && bottom >= 0 && bottom < height / 2, `vertical: ${top}, ${bottom}`);
      }
    });
  }
}
