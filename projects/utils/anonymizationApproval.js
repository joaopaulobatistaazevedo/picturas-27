// Update alongside the worker's approved artifact manifest after BLUR-006/008 pass.
const approvedHashes = Object.freeze({
  faces: "3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e",
  plates: "c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076",
});

function modelHashes(classes) {
  if (!classes?.length || !classes.every(target => Object.hasOwn(approvedHashes, target)
    && /^[a-f0-9]{64}$/.test(approvedHashes[target]))) return null;
  return Object.fromEntries(classes.map(target => [target, approvedHashes[target]]));
}

module.exports = { modelHashes, modelsApproved: () => Boolean(modelHashes(["faces", "plates"])) };
