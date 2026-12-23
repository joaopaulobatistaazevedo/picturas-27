const { problem } = require("./anonymizationExport");

function reviewMasks(masks, duration) {
  if (
    !Array.isArray(masks) ||
    masks.length > 100 ||
    !Number.isFinite(duration) ||
    masks.some((mask) => {
      if (!Array.isArray(mask) || mask.length !== 6 || !mask.every(Number.isFinite)) return true;
      const [x, y, w, h, start, end] = mask;
      return !(
        x >= 0 &&
        y >= 0 &&
        w > 0 &&
        h > 0 &&
        x + w <= 1 &&
        y + h <= 1 &&
        start >= 0 &&
        start < end &&
        end <= duration + 0.001
      );
    })
  )
    throw problem(422, "Choose valid rectangles and time intervals");
  return masks;
}
module.exports = { reviewMasks };
