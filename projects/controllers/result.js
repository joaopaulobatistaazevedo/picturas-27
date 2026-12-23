var Result = require("../models/result");
const AnonymizationRun = require("../models/anonymizationRun");

module.exports.getAll = async (user_id, project_id) => {
  return await Result.find({ user_id: user_id, project_id: project_id })
    .sort({ _id: 1 })
    .exec();
};

module.exports.getOne = async (user_id, project_id, img_id) => {
  return await Result.findOne({
    user_id: user_id,
    project_id: project_id,
    img_id: img_id,
  }).exec();
};

module.exports.create = async (result) => {
  return await Result.create(result);
};

module.exports.update = (user_id, project_id, img_id, result) => {
  return Result.updateOne(
    { user_id: user_id, project_id: project_id, img_id: img_id },
    result,
  );
};

module.exports.delete = (user_id, project_id, img_id) => {
  return Result.deleteOne({
    user_id: user_id,
    project_id: project_id,
    img_id: img_id,
  });
};

module.exports.getAllByToken = async (user_id, project_id, token) => {
  return await Result.find({ user_id, project_id, token })
    .sort({ _id: 1 })
    .exec();
};

module.exports.deleteByToken = async (user_id, project_id, token) => {
  return await Result.deleteMany({ user_id, project_id, token }).exec();
};

module.exports.deleteById = (user_id, project_id, id) => {
  return Result.deleteOne({ user_id, project_id, _id: id }).exec();
};

module.exports.getVisible = async (project, token) => {
  const legacy = await module.exports.getAllByToken(project.user_id, project._id, token);
  const exports = await AnonymizationRun.find({
    owner: project.user_id, project: project._id, mode: "render", baselineToken: token,
    status: { $in: ["succeeded", "no-targets"] }, outputReference: { $type: "string" },
    sourceId: { $in: project.imgs.map(image => image._id) },
  }).sort({ _id: -1 }).lean();
  const selected = new Map();
  const joins = await require("../models/compositionRun").find({
    ownerId:String(project.user_id), projectId:String(project._id), preview:false, discarded:{$ne:true},
    baselineToken:token, "outputs.state":"succeeded",
  }).sort({createdAt:-1}).lean();
  for (const run of joins) for (const out of run.outputs) {
    if (out.state !== "succeeded" || out.sourceIds.some(id=>selected.has(id) ||
        !project.imgs.some(item=>String(item._id)===id))) continue;
    for (const id of out.sourceIds) selected.set(id,[]);
    selected.set(out.sourceIds[0],out.artifacts.map((file,index)=>({
      ...file, user_id:run.ownerId, project_id:run.projectId, runId:run.runId, outputId:out.outputId,
      sourceIds:out.sourceIds, img_id:out.sourceIds[0], _id:run.runId+"-"+out.outputId+"-"+index,
    })));
  }
  for (const run of exports) {
    const source = String(run.sourceId);
    if (selected.has(source)) continue;
    selected.set(source, run.artifacts.map((file, index) => ({
      ...file, user_id: run.owner, project_id: run.project,
      img_id: run.sourceId, _id: run.runId + "-" + index,
    })));
  }
  return [...legacy.filter(result => !selected.has(String(result.img_id))), ...[...selected.values()].flat()];
};
