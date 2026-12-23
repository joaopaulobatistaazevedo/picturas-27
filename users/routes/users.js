var express = require("express");
var router = express.Router();

const axios = require("axios");
const fs = require("fs");
const https = require("https");

const auth = require("../auth/auth");
const { requireInternalToken } = require("../auth/internal");
const SilenceQuota = require("../models/silenceQuota");
const { changeQuota } = require("../controllers/runQuota");
const User = require("../controllers/user");   

// lê as chaves/certificados locais (estes ficheiros EXISTEM no api-gateway-ms)
const key = fs.readFileSync(__dirname + "/../certs/selfsigned.key");
const cert = fs.readFileSync(__dirname + "/../certs/selfsigned.crt");

// agente HTTPS com cert + key
const httpsAgent = new https.Agent({
  rejectUnauthorized: false,
  cert,
  key,
});

// hostname interno do microserviço de users
const usersURL = "https://users:10001/";

// URL interna do microserviço de projects
const projects_ms = "https://projects:10002/projects/";

const max_free_daily_op = process.env.FREE_DAILY_OP || 5;

router.put("/internal/silence-quota/:user/:day/:request", requireInternalToken, async (req, res, next) => {
  const { user, day, request } = req.params;
  const { action } = req.body;
  if (!/^[0-9a-f]{24}$/i.test(user) || !/^\d{4}-\d{2}-\d{2}$/.test(day)
      || !/^silence-analysis-[0-9a-f-]{36}$/.test(request)
      || !["reserve", "complete", "release"].includes(action)) return res.sendStatus(422);
  const key = `${user}:${day}`;
  try {
    if (action === "release") {
      await SilenceQuota.updateOne({ _id: key }, { $pull: { requests: { id: request, completed: false } } });
      return res.sendStatus(204);
    }
    if (action === "complete") {
      // Repeated settlement is successful, but an expired pending reservation
      // must not become a completed analysis after its slot was reused.
      if (await SilenceQuota.exists({ _id: key, requests: { $elemMatch: { id: request, completed: true } } })) {
        return res.sendStatus(204);
      }
      const now = new Date();
      const update = await SilenceQuota.updateOne({ _id: key, requests: { $elemMatch: {
        id: request, completed: false, expiresAt: { $gt: now },
      } } }, { $set: { "requests.$.completed": true } });
      if (update.modifiedCount || await SilenceQuota.exists({
        _id: key, requests: { $elemMatch: { id: request, completed: true } },
      })) return res.sendStatus(204);
      return res.sendStatus(409);
    }
    const now = new Date();
    const requestedExpiry = req.body.deadline === undefined
      ? new Date(+now + 15 * 60 * 1000) : new Date(req.body.deadline);
    if (!Number.isFinite(requestedExpiry.getTime()) || requestedExpiry <= now
        || requestedExpiry > new Date(+now + 60 * 60 * 1000)) return res.sendStatus(422);
    if (day !== now.toISOString().slice(0, 10)) return res.sendStatus(409);
    try {
      await SilenceQuota.updateOne({ _id: key }, { $setOnInsert: { requests: [] } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    const update = await SilenceQuota.updateOne({
      _id: key,
      "requests.id": { $ne: request },
      $expr: { $lt: [{ $size: { $filter: {
        input: "$requests", as: "entry",
        cond: { $or: ["$$entry.completed", { $gt: ["$$entry.expiresAt", now] }] },
      } } }, 15] },
    }, { $push: { requests: { id: request, completed: false, expiresAt: requestedExpiry } } });
    if (update.modifiedCount || await SilenceQuota.exists({ _id: key, "requests.id": request })) {
      return res.sendStatus(204);
    }
    return res.sendStatus(403);
  } catch (error) {
    return next(error);
  }
});

function get_cur_date() {
  const date = new Date();
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();

  return { year: year, month: month, day: day };
}

function removeSensitiveInfo(user) {
  const userObj = user.toObject ? user.toObject() : user; // Ensure it's a plain object
  const { password_hash, ...userWithoutPassword } = userObj; // Destructure to exclude password_hash
  return userWithoutPassword;
}

function getRemainingOperations(user) {
  if (user.type === "premium") return null; 

  const { year, month, day } = get_cur_date();
  const today = new Date(year, month, day);

  const opToday = user.operations.find(
    (o) => o.day.getTime() === today.getTime()
  );

  const used = opToday ? opToday.processed : 0;

  if (user.type === "free")
    return Math.max(0, max_free_daily_op - used);

  // anonymous não pode usar advanced_tools -> 0 operações “pagas”
  if (user.type === "anonymous") return 0;

  return 0;
}


router.put("/internal/run-quota/:user/:day/:request", requireInternalToken, async (req, res, next) => {
  const { user, day, request: id } = req.params;
  const { action } = req.body;
  if (!/^[a-f0-9]{24}$/i.test(user) || !/^\d{4}-\d{2}-\d{2}$/.test(day)
    || !/^[a-z0-9-]{1,80}$/i.test(id)) return res.sendStatus(422);
  const date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) return res.sendStatus(422);
  const request = { id, day, action };
  const validSource = source => typeof source === "string" && /^[a-f0-9]{24}$/i.test(source);
  if (action === "reserve") {
    const { units } = req.body;
    const deadline = new Date(req.body.deadline);
    if (!Array.isArray(units) || units.length < 1 || units.length > 1000
      || units.some(unit => !unit || !validSource(unit.source) || !Number.isSafeInteger(unit.cost)
         || unit.cost < 1 || unit.cost > 1000)
      || new Set(units.map(unit => unit.source)).size !== units.length
      || !Number.isFinite(+deadline) || +deadline > Date.now() + 60 * 60_000) return res.sendStatus(422);
    request.units = units.map(({ source, cost }) => ({ source, cost })).sort((a, b) => a.source.localeCompare(b.source));
    request.deadline = deadline;
  } else if (action === "settle") {
    const { source, used } = req.body;
    if (!validSource(source) || !Number.isSafeInteger(used) || used < 0) return res.sendStatus(422);
    Object.assign(request, { source, used });
  } else {
    return res.sendStatus(422);
  }
  try {
    return res.json(await changeQuota(user, request, Number(max_free_daily_op)));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  }
});

async function legacyQuota(req, res, action, noQuotaStatus, successStatus) {
  const cost = Number(req.params.advanced_tools);
  if (!Number.isSafeInteger(cost) || cost < 0 || (action === "refund" && cost === 0)) {
    return res.status(400).jsonp("Invalid operations number");
  }
  try {
    await changeQuota(req.params.user, { day: new Date().toISOString().slice(0, 10), action, cost },
      Number(max_free_daily_op));
    return successStatus === 204 ? res.sendStatus(204) : res.status(successStatus).jsonp(true);
  } catch (error) {
    if (error.status === 403) return res.status(noQuotaStatus).jsonp("No more daily_operations available");
    return res.status(error.status === 404 ? 404 : 701).jsonp("Error updating user's operations");
  }
}

// Get list of all users
router.get("/", function (req, res, next) {
  User.getAll()
    .then((users) => res.status(200).jsonp(users))
    .catch((_) => res.status(700).jsonp(`Error acquiring all users`));
});

router.get("/validate/:user", function (req, res, next) {
  if (!req.headers.authorization) {
    return res.status(400).jsonp("Missing or invalid Authorization header.");
  }
  User.getOne(req.params.user)
    .then((user) => {
      const token = req.headers.authorization.split(" ")[1];
      try {
        const isValid = auth.validate_jwt(user, token);
        if (isValid) {
          const userResponse = removeSensitiveInfo(user);
          const remaining_operations = getRemainingOperations(user);

          res.status(200).json({
            user: { ...userResponse, remaining_operations },
            token: token,
          });
        } else res.status(401).jsonp("Invalid token.");
      } catch (err) {
        console.error(err);
        res.status(500).jsonp("Error validating token.");
      }
    })
    .catch((_) => res.status(701).jsonp(`Error acquiring user's information.`));
});

// Get specific user
router.get("/:user", function (req, res, next) {
  User.getOne(req.params.user)
    .then((user) => {
      const userResponse = removeSensitiveInfo(user);
      const remaining_operations = getRemainingOperations(user);
      res.status(200).jsonp({ ...userResponse, remaining_operations });
    })
    .catch((_) => res.status(701).jsonp(`Error acquiring user's information.`));
});

// Check user type
router.get("/:user/type/", function (req, res, next) {
  User.getOne(req.params.user)
    .then((user) => {
      res.status(200).send({ type: user.type });
    })
    .catch((_) => res.status(701).jsonp(`Error acquiring user's information.`));
});

// Test if we can process a project based on the number of advanced tools
router.get("/:user/process/:advanced_tools", (req, res) => legacyQuota(req, res, "legacy", 701, 200));

// Create a new user
router.post("/", function (req, res, next) {
  const user = {
    name: req.body.name || undefined,
    email: req.body.email || undefined,
    type: req.body.type || "free",
    operations: [],
  };

  // Handle anonymous user properly
  if (req.body.type === "anonymous") {
    user.email = undefined;
    user.password = "";
  } else {
    user.password = req.body.password;
  }

  User.create(user)
    .then((createdUser) => {
      const userResponse = removeSensitiveInfo(createdUser);
      const remaining_operations = getRemainingOperations(createdUser);

      res.status(201).jsonp({
        user: { ...userResponse, remaining_operations },
        jwt: auth.get_jwt(createdUser),
      });
    })
    .catch((err) => {
      console.error("USERS-MS ERROR CREATING USER:");
      console.error(err);              // stack completo
      console.error(err.message);
      console.error(err?.errors);      // mongoose validation errors
      console.error(err?.response?.data);

      res.status(702).jsonp("Error creating a new user.");
    });
});

// Login user
router.post("/:email/login", function (req, res, next) {
  User.getOneEmailWithPassword(req.params.email)
    .then(async (user) => {
      if (!user || !user.password_hash)
        return res.status(401).jsonp("The provided credentials are incorrect");
      const correct_pass = await auth.authenticate(req.body.password, user);
      if (correct_pass) {
        const userResponse = removeSensitiveInfo(user);
        const remaining_operations = getRemainingOperations(user);

        res.status(200).jsonp({
          user: { ...userResponse, remaining_operations },
          jwt: auth.get_jwt(user),
        });
      } else res.status(401).jsonp("The provided credentials are incorrect");
    })
    .catch((_) => res.status(701).jsonp(`Error acquiring user's information.`));
});

// Update user info
router.put("/:user", function (req, res, next) {
  User.getOne(req.params.user)
    .then((user) => {
      delete user.operations;
      user.name = req.body.name || user.name;
      user.email = req.body.email || user.email;
      user.type = req.body.type || user.type;

      if (req.body.password != null) {
        user.password = req.body.password || user.password;

        User.updatePassword(req.params.user, user)
          .then((_) => res.sendStatus(204))
          .catch((_) =>
            res.status(703).jsonp(`Error updating user's information`),
          );
      } else {
        User.update(req.params.user, user)
          .then((_) => res.sendStatus(204))
          .catch((_) =>
            res.status(704).jsonp(`Error updating user's information`),
          );
      }
    })
    .catch((_) => res.status(701).jsonp(`Error acquiring user's information.`));
});

// Update number of advanced tools used
router.put("/:user/process/:advanced_tools", (req, res) => legacyQuota(req, res, "legacy", 799, 204));

router.post("/:user/process/refund/:advanced_tools", (req, res) => legacyQuota(req, res, "refund", 701, 200));

// Delete a user + all related data (projects, daily ops, etc.)
router.delete("/:user", async function (req, res, next) {
  const userId = req.params.user;

  try {
    // Garantir que o user do token é o mesmo
    // Se o API Gateway já valida isto, podes confiar nele.
    if (!req.headers.authorization) {
      return res.status(401).jsonp("Missing Authorization header");
    }

    const authHeader = req.headers.authorization;

    // 1) Apagar projetos do utilizador no projects-ms
    try {
      await axios.delete(projects_ms + userId, {
        httpsAgent,
        headers: {
          Authorization: authHeader,
        },
      });
    } catch (err) {
      console.error(
        "Error deleting user's projects:",
        err.response?.status,
        err.response?.data
      );
      // Se for para falhar logo: return res.status(502).jsonp("Error deleting user's projects");
      // Aqui estou a continuar mesmo que dê erro, para não bloquear o delete de conta.
    }

    // 2) Apagar o próprio utilizador
    await User.delete(userId);

    // 3) (Opcional) Apagar daily_operations associadas ao user
    // if (dailyoperationsModel) {
    //   await dailyoperationsModel.dailyOperation_deleteByUserId(userId);
    // }

    return res.sendStatus(204);
  } catch (err) {
    console.error("Error deleting user and related data:", err);
    return res
      .status(705)
      .jsonp(`Error deleting user's information and related data`);
  }
});


module.exports = router;
