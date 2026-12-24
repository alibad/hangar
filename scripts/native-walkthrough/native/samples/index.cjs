// Some apps show their owner's own data. Give those a made-up set before anything is filmed.
const fs = require("fs"),
  path = require("path");
module.exports = async (page, id) => {
  const file = path.join(__dirname, id + ".cjs");
  if (fs.existsSync(file)) await require(file)(page);
};
