const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  Events,
  EmbedBuilder
} = require("discord.js");

const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config();

// ================= CONFIGURATION =================

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = "1562241765333930134";

const SYSTEM_LOG_CHANNEL_ID = "1579903305138708651";

const AUTHORIZED_EXP_ROLES = [
  "1567085715404230748",
  "1567085643853598871",
  "1563266928934518815",
  "1562269075412094986"
];

// Members with this role cannot receive EXP.
const EXCLUDED_EXP_ROLE = "1567086620933627975";

const HEALTH_INTERVAL = 2 * 60 * 60 * 1000;

// ================= DATABASE =================

const DATA_FILE = path.join(__dirname, "exp-data.json");

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    }
  } catch (error) {
    console.error("Database loading error:", error);
  }

  return {};
}

let expData = loadData();

function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(expData, null, 2));
}

function getExp(userId) {
  return expData[userId]?.exp || 0;
}

// ================= DISCORD CLIENT =================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

// ================= SLASH COMMANDS =================

const commands = [

  new SlashCommandBuilder()
    .setName("expadd")
    .setDescription("Add EXP to a member.")
    .addUserOption(option =>
      option.setName("member")
        .setDescription("Member receiving EXP")
        .setRequired(true))
    .addIntegerOption(option =>
      option.setName("amount")
        .setDescription("Amount of EXP")
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(100000))
    .addStringOption(option =>
      option.setName("reason")
        .setDescription("Reason for adding EXP")
        .setRequired(false)),

  new SlashCommandBuilder()
    .setName("expremove")
    .setDescription("Remove EXP from a member.")
    .addUserOption(option =>
      option.setName("member")
        .setDescription("Member losing EXP")
        .setRequired(true))
    .addIntegerOption(option =>
      option.setName("amount")
        .setDescription("Amount of EXP")
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(100000))
    .addStringOption(option =>
      option.setName("reason")
        .setDescription("Reason for removing EXP")
        .setRequired(false)),

  new SlashCommandBuilder()
    .setName("expview")
    .setDescription("View a member's EXP.")
    .addUserOption(option =>
      option.setName("member")
        .setDescription("Member to check")
        .setRequired(false)),

  new SlashCommandBuilder()
    .setName("explb")
    .setDescription("View the EXP leaderboard."),

  new SlashCommandBuilder()
    .setName("roles")
    .setDescription("View a member's server roles.")
    .addUserOption(option =>
      option.setName("member")
        .setDescription("Member to inspect")
        .setRequired(false)),

  new SlashCommandBuilder()
    .setName("roleid")
    .setDescription("Find a server role ID.")
    .addRoleOption(option =>
      option.setName("role")
        .setDescription("Role to inspect")
        .setRequired(true))

].map(command => command.toJSON());

// ================= HELPERS =================

function canManageExp(member) {
  return member.roles.cache.some(role =>
    AUTHORIZED_EXP_ROLES.includes(role.id)
  );
}

async function getLogChannel() {
  try {
    return await client.channels.fetch(SYSTEM_LOG_CHANNEL_ID);
  } catch {
    return null;
  }
}

async function sendSystemLog(message) {
  const channel = await getLogChannel();

  if (channel && channel.isTextBased()) {
    await channel.send({ content: message }).catch(console.error);
  }
}

function hasExcludedRole(member) {
  return member.roles.cache.has(EXCLUDED_EXP_ROLE);
}

// ================= COMMAND HANDLER =================

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName } = interaction;

  try {

    // -------- EXP ADD --------

    if (commandName === "expadd") {
      if (!canManageExp(interaction.member)) {
        return interaction.reply({
          content: "You are not authorized to use this command.",
          ephemeral: true
        });
      }

      const user = interaction.options.getUser("member");
      const amount = interaction.options.getInteger("amount");
      const reason = interaction.options.getString("reason") || "No reason provided.";

      const member = await interaction.guild.members.fetch(user.id);

      if (hasExcludedRole(member)) {
        return interaction.reply({
          content: "This member is excluded from receiving EXP.",
          ephemeral: true
        });
      }

      if (!expData[user.id]) {
        expData[user.id] = { exp: 0 };
      }

      expData[user.id].exp += amount;
      saveData();

      await interaction.reply({
        content: `Successfully added **${amount} EXP** to ${user}.\nNew balance: **${getExp(user.id)} EXP**`,
        ephemeral: true
      });

      await sendSystemLog(
        `**EXP Added**\nMember: ${user.tag} (${user.id})\nAmount: ${amount}\nReason: ${reason}\nBy: ${interaction.user.tag}`
      );
    }

    // -------- EXP REMOVE --------

    else if (commandName === "expremove") {
      if (!canManageExp(interaction.member)) {
        return interaction.reply({
          content: "You are not authorized to use this command.",
          ephemeral: true
        });
      }

      const user = interaction.options.getUser("member");
      const amount = interaction.options.getInteger("amount");
      const reason = interaction.options.getString("reason") || "No reason provided.";

      const currentExp = getExp(user.id);

      if (currentExp === 0) {
        return interaction.reply({
          content: "This member has no EXP to remove.",
          ephemeral: true
        });
      }

      if (!expData[user.id]) {
        expData[user.id] = { exp: 0 };
      }

      const removed = Math.min(amount, currentExp);
      expData[user.id].exp -= removed;
      saveData();

      await interaction.reply({
        content: `Removed **${removed} EXP** from ${user}.\nNew balance: **${getExp(user.id)} EXP**`,
        ephemeral: true
      });

      await sendSystemLog(
        `**EXP Removed**\nMember: ${user.tag} (${user.id})\nAmount: ${removed}\nReason: ${reason}\nBy: ${interaction.user.tag}`
      );
    }

    // -------- EXP VIEW --------

    else if (commandName === "expview") {
      const user = interaction.options.getUser("member") || interaction.user;

      await interaction.reply({
        content: `**${user.username}'s EXP:** ${getExp(user.id)}`,
        ephemeral: true
      });
    }

    // -------- LEADERBOARD --------

    else if (commandName === "explb") {
      const leaderboard = Object.entries(expData)
        .sort((a, b) => b[1].exp - a[1].exp)
        .slice(0, 10);

      if (leaderboard.length === 0) {
        return interaction.reply({
          content: "The EXP leaderboard is currently empty.",
          ephemeral: true
        });
      }

      const lines = await Promise.all(
        leaderboard.map(async ([userId, data], index) => {
          let username = userId;

          try {
            const user = await client.users.fetch(userId);
            username = user.username;
          } catch {}

          return `**${index + 1}.** ${username} — **${data.exp} EXP**`;
        })
      );

      const embed = new EmbedBuilder()
        .setTitle("IceVenger EXP Leaderboard")
        .setDescription(lines.join("\n"))
        .setColor(0x3498db)
        .setTimestamp();

      await interaction.reply({ embeds: [embed] });
    }

    // -------- MEMBER ROLES --------

    else if (commandName === "roles") {
      const user = interaction.options.getUser("member") || interaction.user;
      const member = await interaction.guild.members.fetch(user.id);

      const roles = member.roles.cache
        .filter(role => role.id !== interaction.guild.id)
        .map(role => `${role.name} — \`${role.id}\``);

      await interaction.reply({
        content: roles.length
          ? `**Roles for ${user.username}:**\n${roles.join("\n")}`
          : `${user.username} has no additional roles.`,
        ephemeral: true
      });
    }

    // -------- ROLE ID --------

    else if (commandName === "roleid") {
      const role = interaction.options.getRole("role");

      await interaction.reply({
        content: `**Role:** ${role.name}\n**Role ID:** \`${role.id}\``,
        ephemeral: true
      });
    }

  } catch (error) {
    console.error(`Command error (${commandName}):`, error);

    const message = {
      content: "An error occurred while executing this command.",
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(message).catch(() => {});
    } else {
      await interaction.reply(message).catch(() => {});
    }

    await sendSystemLog(
      `**Command Error**\nCommand: ${commandName}\nError: ${error.message}`
    );
  }
});

// ================= SYSTEM HEALTH =================

async function sendHealthReport() {
  const channel = await getLogChannel();
  if (!channel || !channel.isTextBased()) return;

  const guild = await client.guilds.fetch(GUILD_ID);

  const embed = new EmbedBuilder()
    .setTitle("IceVenger Expedition Bot — System Health")
    .setColor(0x2ecc71)
    .addFields(
      { name: "Status", value: "Online", inline: true },
      { name: "Latency", value: `${client.ws.ping} ms`, inline: true },
      { name: "Uptime", value: `${Math.floor(client.uptime / 60000)} minutes`, inline: true },
      { name: "Server", value: guild.name, inline: true },
      { name: "Guild ID", value: GUILD_ID, inline: true }
    )
    .setTimestamp();

  await channel.send({ embeds: [embed] });
}

// ================= BOT STARTUP =================

client.once(Events.ClientReady, async readyClient => {
  console.log(`Logged in as ${readyClient.user.tag}`);

  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);

    await rest.put(
      Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
      { body: commands }
    );

    console.log("Slash commands registered successfully.");
  } catch (error) {
    console.error("Command registration failed:", error);
  }

  await sendSystemLog("IceVenger Expedition Bot is online.");

  await sendHealthReport();

  setInterval(() => {
    sendHealthReport().catch(error => {
      console.error("Health report error:", error);
      sendSystemLog(`Health report failed: ${error.message}`);
    });
  }, HEALTH_INTERVAL);
});

// ================= ERROR HANDLING =================

process.on("unhandledRejection", error => {
  console.error("Unhandled rejection:", error);
  sendSystemLog(`Unhandled rejection: ${String(error)}`);
});

if (!TOKEN || !CLIENT_ID) {
  console.error("Missing DISCORD_TOKEN or CLIENT_ID in environment variables.");
  process.exit(1);
}

client.login(TOKEN);
