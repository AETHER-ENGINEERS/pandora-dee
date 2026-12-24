#!/usr/bin/env python3
"""Add the tools Jade needs to Vector's official vector-agent (MCP server):
send_message (DM or channel, threaded replies), react, send_typing, edit_message, delete_message
(hers anywhere, and in a DM her copy of one she received), hide_community_message (someone else's, as a
moderator), create_channel_with and edit_channel (a channel's view: chat, forum or voice, and its topic),
send_file_bytes (a file sent as base64, DM or channel), download_attachment (returns base64),
get_new_events (reactions, edits, deletes, who's typing, community invites, removals) and emoji packs (subscribe_emoji_pack,
unsubscribe_emoji_pack, list_emojis, refresh_emoji_packs: the same names the home host's bridge uses).

Written against Vector v0.5.2, whose own vector-agent already has community nicknames
(get_community_nicknames, set_community_nickname), voice calls (voice_join, voice_leave, voice_state),
delete_dm and delete_community_message: those are used as they are.

Usage: python3 patch_vector_agent.py <path to Vector/crates/vector-agent>
Safe to run twice: an already patched tree is left alone.
"""
import sys, pathlib

MARK = '// jade-vector additions'

HELPERS = r'''
// jade-vector additions: request types and helpers for the tools Jade Vault uses.

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeSendRequest {
    #[schemars(description = "Chat id: an npub for a DM, or a Community channel id")]
    pub chat_id: String,
    #[schemars(description = "Message content")]
    pub content: String,
    #[schemars(description = "Optional id of a message to answer as a threaded reply")]
    #[serde(default)]
    pub replied_to: Option<String>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeReactRequest {
    #[schemars(description = "Chat id: an npub for a DM, or a Community channel id")]
    pub chat_id: String,
    #[schemars(description = "Id of the message to react to")]
    pub message_id: String,
    #[schemars(description = "A unicode emoji, e.g. 👍")]
    pub emoji: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeChatRequest {
    #[schemars(description = "Chat id: an npub for a DM, or a Community channel id")]
    pub chat_id: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeEditRequest {
    #[schemars(description = "Chat id: an npub for a DM, or a Community channel id")]
    pub chat_id: String,
    #[schemars(description = "Id of a message this account sent")]
    pub message_id: String,
    #[schemars(description = "The new content")]
    pub content: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeMessageRefRequest {
    #[schemars(description = "Chat id: an npub for a DM, or a Community channel id")]
    pub chat_id: String,
    #[schemars(description = "Id of a message this account sent")]
    pub message_id: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeHideRequest {
    #[schemars(description = "Community channel id (hex)")]
    pub chat_id: String,
    #[schemars(description = "Id of someone else's message to take down (your role needs Manage Messages)")]
    pub message_id: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeNewChannelRequest {
    #[schemars(description = "Community id (hex)")]
    pub community_id: String,
    #[schemars(description = "Channel name")]
    pub name: String,
    #[schemars(description = "Private: a key of its own, read only by those let in")]
    #[serde(default)]
    pub private: bool,
    #[schemars(description = "chat (the default), forum or voice")]
    #[serde(default)]
    pub view: Option<String>,
    #[schemars(description = "Optional topic")]
    #[serde(default)]
    pub topic: Option<String>,
    #[schemars(description = "Optional category id (hex)")]
    #[serde(default)]
    pub category_id: Option<String>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeEditChannelRequest {
    #[schemars(description = "Community id (hex)")]
    pub community_id: String,
    #[schemars(description = "Channel id (hex)")]
    pub channel_id: String,
    #[schemars(description = "New name (default: unchanged)")]
    #[serde(default)]
    pub name: Option<String>,
    #[schemars(description = "New topic (default: unchanged; empty clears it)")]
    #[serde(default)]
    pub topic: Option<String>,
    #[schemars(description = "chat, forum or voice (default: unchanged)")]
    #[serde(default)]
    pub view: Option<String>,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeFileBytesRequest {
    #[schemars(description = "Chat id: an npub for a DM, or a Community channel id")]
    pub chat_id: String,
    #[schemars(description = "File name shown to the recipient, e.g. photo.jpg")]
    pub name: String,
    #[schemars(description = "The file's bytes, base64-encoded")]
    pub base64: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct JadeDownloadRequest {
    #[schemars(description = "Id of the message carrying the attachment")]
    pub message_id: String,
    #[schemars(description = "Which attachment of the message (default 0)")]
    #[serde(default)]
    pub index: usize,
    #[schemars(description = "Refuse files bigger than this many megabytes (default 25)")]
    #[serde(default = "jade_default_max_mb")]
    pub max_mb: u64,
}

fn jade_default_max_mb() -> u64 { 25 }

fn jade_is_dm(chat_id: &str) -> bool {
    chat_id.starts_with("npub1")
}

fn jade_ok(text: String) -> Result<CallToolResult, McpError> {
    Ok(CallToolResult::success(vec![Content::text(text)]))
}

fn jade_err(e: impl std::fmt::Display) -> Result<CallToolResult, McpError> {
    Ok(CallToolResult::error(vec![Content::text(e.to_string())]))
}

const JADE_B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn jade_b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b1 = chunk.get(1).copied().unwrap_or(0);
        let b2 = chunk.get(2).copied().unwrap_or(0);
        let n = ((chunk[0] as u32) << 16) | ((b1 as u32) << 8) | (b2 as u32);
        out.push(JADE_B64[((n >> 18) & 63) as usize] as char);
        out.push(JADE_B64[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { JADE_B64[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { JADE_B64[(n & 63) as usize] as char } else { '=' });
    }
    out
}

fn jade_b64_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() / 4 * 3 + 3);
    let mut acc: u32 = 0;
    let mut bits: u32 = 0;
    for c in s.bytes() {
        let v: u8 = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' | b'\n' | b'\r' | b' ' | b'\t' => continue,
            _ => return None,
        };
        acc = (acc << 6) | (v as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
            acc &= (1u32 << bits) - 1;
        }
    }
    Some(out)
}

fn jade_safe_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let clean: String = base
        .chars()
        .map(|c| if c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ') { c } else { '_' })
        .collect();
    let clean = clean.trim().trim_start_matches('.').to_string();
    if clean.is_empty() { "file".to_string() } else { clean }
}

'''

TOOLS = r'''
    // === jade-vector additions: one call shape for DMs and Community channels ===

    #[tool(description = "Send a message to any chat: an npub (DM) or a Community channel id. Set replied_to to answer a message as a threaded reply. Returns the new message id as JSON {message_id}.")]
    async fn send_message(&self, Parameters(req): Parameters<JadeSendRequest>) -> Result<CallToolResult, McpError> {
        let reply_to = req.replied_to.as_deref().filter(|s| !s.is_empty());
        let res: vector_core::Result<String> = if jade_is_dm(&req.chat_id) {
            let sent = match reply_to {
                Some(r) => self.core.send_dm_reply(&req.chat_id, r, &req.content).await,
                None => self.core.send_dm(&req.chat_id, &req.content).await,
            };
            sent.map(|r| r.event_id.unwrap_or(r.pending_id))
        } else {
            self.core.send_community_message(&req.chat_id, &req.content, reply_to).await
        };
        match res {
            Ok(id) => jade_ok(serde_json::json!({ "message_id": id }).to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "React to a message with an emoji, in a DM (chat_id = npub) or a Community channel.")]
    async fn react(&self, Parameters(req): Parameters<JadeReactRequest>) -> Result<CallToolResult, McpError> {
        let res: vector_core::Result<()> = if jade_is_dm(&req.chat_id) {
            self.core.send_reaction(&req.chat_id, &req.message_id, &req.emoji, None).await.map(|_| ())
        } else {
            self.core.send_community_reaction(&req.chat_id, &req.message_id, &req.emoji, None).await
        };
        match res {
            Ok(()) => jade_ok("reacted".to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Show a typing indicator in a chat (lasts a few seconds; send again while still working).")]
    async fn send_typing(&self, Parameters(req): Parameters<JadeChatRequest>) -> Result<CallToolResult, McpError> {
        let res: vector_core::Result<()> = if jade_is_dm(&req.chat_id) {
            self.core.send_typing(&req.chat_id).await
        } else {
            self.core.send_community_typing(&req.chat_id).await
        };
        match res {
            Ok(()) => jade_ok("typing".to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Edit a message this account sent, in a DM or a Community channel.")]
    async fn edit_message(&self, Parameters(req): Parameters<JadeEditRequest>) -> Result<CallToolResult, McpError> {
        let res: vector_core::Result<()> = if jade_is_dm(&req.chat_id) {
            self.core.edit_dm(&req.chat_id, &req.message_id, &req.content).await.map(|_| ())
        } else {
            self.core.edit_community_message(&req.chat_id, &req.message_id, &req.content).await
        };
        match res {
            Ok(()) => jade_ok("edited".to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Delete a message: one this account sent, in a DM or a Community channel, or in a DM one it received (its own copy). Someone else's Community message is not deleted here: the answer starts with not_mine, and hide_community_message takes it down where your role allows.")]
    async fn delete_message(&self, Parameters(req): Parameters<JadeMessageRefRequest>) -> Result<CallToolResult, McpError> {
        if jade_is_dm(&req.chat_id) {
            return match self.core.delete_dm(&req.message_id).await {
                Ok(outcome) => jade_ok(serde_json::to_string(&outcome).unwrap_or_else(|_| "deleted".to_string())),
                Err(e) => jade_err(e),
            };
        }
        if let Some((_, msg)) = self.core.get_message(&req.message_id).await {
            if !msg.mine {
                return jade_err("not_mine: that message is someone else's; hide_community_message takes it down where your role has Manage Messages");
            }
        }
        match self.core.delete_community_message_in(&req.chat_id, &req.message_id).await {
            Ok(()) => jade_ok("deleted".to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Take down someone else's message in a Community channel, as a moderator (your role needs Manage Messages). Members' clients check your authority against the roster and drop it.")]
    async fn hide_community_message(&self, Parameters(req): Parameters<JadeHideRequest>) -> Result<CallToolResult, McpError> {
        match self.core.hide_community_message(&req.chat_id, &req.message_id).await {
            Ok(()) => jade_ok("hidden".to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Create a channel in a Community with its view (chat, forum or voice), topic and category. Returns JSON {channel_id}.")]
    async fn create_channel_with(&self, Parameters(req): Parameters<JadeNewChannelRequest>) -> Result<CallToolResult, McpError> {
        let mut opts = vector_core::NewChannel::default();
        if req.private {
            opts = opts.private();
        }
        if let Some(v) = req.view.as_deref().filter(|s| !s.is_empty()) {
            opts = opts.view(v);
        }
        if let Some(t) = req.topic.as_deref().filter(|s| !s.is_empty()) {
            opts = opts.topic(t);
        }
        if let Some(c) = req.category_id.as_deref().filter(|s| !s.is_empty()) {
            opts = opts.in_category(c);
        }
        match self.core.create_channel_with(&req.community_id, &req.name, &opts).await {
            Ok(id) => jade_ok(serde_json::json!({ "channel_id": id }).to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Change a Community channel's name, topic or view (chat, forum or voice). What is not given stays as it is.")]
    async fn edit_channel(&self, Parameters(req): Parameters<JadeEditChannelRequest>) -> Result<CallToolResult, McpError> {
        let held = self.core.list_communities().await;
        let current = held
            .iter()
            .filter(|c| c.get("community_id").and_then(|v| v.as_str()) == Some(req.community_id.as_str()))
            .flat_map(|c| c.get("channels").and_then(|v| v.as_array()).cloned().unwrap_or_default())
            .find(|ch| ch.get("channel_id").and_then(|v| v.as_str()) == Some(req.channel_id.as_str()));
        let Some(current) = current else {
            return jade_err("No such channel in that Community (list_communities shows them)");
        };
        let field = |k: &str| current.get(k).and_then(|v| v.as_str()).map(str::to_string);
        let name = req.name.clone().filter(|s| !s.trim().is_empty()).or_else(|| field("name")).unwrap_or_default();
        let topic = req.topic.clone().or_else(|| field("topic"));
        let view = req.view.clone().filter(|s| !s.is_empty()).or_else(|| field("view")).unwrap_or_else(|| "chat".to_string());
        match self.core.edit_channel_details(&req.community_id, &req.channel_id, &name, topic.as_deref(), &view).await {
            Ok(()) => jade_ok(serde_json::json!({ "channel_id": req.channel_id, "name": name, "topic": topic, "view": view }).to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Send a file given as base64 bytes (no file path needed), as an encrypted attachment in a DM or a Community channel. Returns JSON {message_id}.")]
    async fn send_file_bytes(&self, Parameters(req): Parameters<JadeFileBytesRequest>) -> Result<CallToolResult, McpError> {
        let Some(bytes) = jade_b64_decode(&req.base64) else {
            return jade_err("base64 is not valid");
        };
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join("jade-vector").join(format!("{}-{}", std::process::id(), stamp));
        if let Err(e) = std::fs::create_dir_all(&dir) {
            return jade_err(e);
        }
        let path = dir.join(jade_safe_name(&req.name));
        if let Err(e) = std::fs::write(&path, &bytes) {
            let _ = std::fs::remove_dir_all(&dir);
            return jade_err(e);
        }
        let path_s = path.to_string_lossy().into_owned();
        let res: vector_core::Result<String> = if jade_is_dm(&req.chat_id) {
            self.core.send_file(&req.chat_id, &path_s).await.map(|r| r.event_id.unwrap_or(r.pending_id))
        } else {
            self.core.send_community_file(&req.chat_id, &path_s).await
        };
        let _ = std::fs::remove_dir_all(&dir);
        match res {
            Ok(id) => jade_ok(serde_json::json!({ "message_id": id }).to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Download and decrypt an attachment of a received (or sent) message. Returns JSON {name, extension, size, base64}.")]
    async fn download_attachment(&self, Parameters(req): Parameters<JadeDownloadRequest>) -> Result<CallToolResult, McpError> {
        let Some((chat_id, msg)) = self.core.get_message(&req.message_id).await else {
            return jade_err("No such message");
        };
        let Some(att) = msg.attachments.get(req.index) else {
            return jade_err(format!("That message has {} attachment(s)", msg.attachments.len()));
        };
        let author: Option<String> = if msg.mine {
            self.core.my_npub()
        } else {
            msg.npub.clone().or_else(|| if jade_is_dm(&chat_id) { Some(chat_id.clone()) } else { None })
        };
        match self.core.download_attachment_from(att, author.as_deref()).await {
            Ok(bytes) => {
                let max = req.max_mb.saturating_mul(1024 * 1024) as usize;
                if bytes.len() > max {
                    return jade_err(format!("The file is {} bytes, over the {} MB limit", bytes.len(), req.max_mb));
                }
                jade_ok(serde_json::json!({
                    "name": att.name,
                    "extension": att.extension,
                    "size": bytes.len(),
                    "base64": jade_b64_encode(&bytes),
                }).to_string())
            }
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Events since the last call besides messages: reactions, edits and deletes, Community invites waiting for consent, and being removed from a Community. Returns and clears the buffer.")]
    async fn get_new_events(&self) -> Result<CallToolResult, McpError> {
        let events = crate::handler::jade_drain_events();
        jade_ok(serde_json::to_string(&events).unwrap_or_else(|_| "[]".to_string()))
    }

'''

HANDLER_TOP = r'''
// jade-vector additions: a buffer of non-message events, drained by the get_new_events tool.
static JADE_EVENTS: std::sync::OnceLock<std::sync::Mutex<Vec<serde_json::Value>>> = std::sync::OnceLock::new();

fn jade_events() -> &'static std::sync::Mutex<Vec<serde_json::Value>> {
    JADE_EVENTS.get_or_init(|| std::sync::Mutex::new(Vec::new()))
}

pub fn jade_push_event(v: serde_json::Value) {
    if let Ok(mut b) = jade_events().lock() {
        if b.len() >= 1000 {
            b.remove(0);
        }
        b.push(v);
    }
}

pub fn jade_drain_events() -> Vec<serde_json::Value> {
    match jade_events().lock() {
        Ok(mut b) => b.drain(..).collect(),
        Err(_) => Vec::new(),
    }
}
'''

REMOVED_PUSH = '''        jade_push_event(serde_json::json!({ "type": "removed", "community_id": community_id }));
'''
REMOVED_METHOD = '''
    fn on_community_self_removed(&self, community_id: &str) {
''' + REMOVED_PUSH + '''    }
'''

HANDLER_METHODS = r'''
    // jade-vector additions
    fn on_reaction_received(&self, chat_id: &str, msg: &Message) {
        jade_push_event(serde_json::json!({ "type": "reaction", "chat_id": chat_id, "message_id": msg.id, "mine": msg.mine, "reactions": msg.reactions }));
    }

    fn on_message_deleted(&self, chat_id: &str, message_id: &str) {
        jade_push_event(serde_json::json!({ "type": "deleted", "chat_id": chat_id, "message_id": message_id }));
    }

    fn on_community_invite(&self, community_id: &str) {
        jade_push_event(serde_json::json!({ "type": "invite", "community_id": community_id }));
    }

    fn on_community_update(&self, chat_id: &str, target_id: &str, msg: &Message) {
        jade_push_event(serde_json::json!({ "type": "update", "chat_id": chat_id, "message_id": target_id, "mine": msg.mine, "edited": msg.edited, "content": msg.content, "reactions": msg.reactions }));
    }

'''

# Who's typing, and edits in direct messages, marked on their own for the same reason as the emoji: she waits while someone
# is still writing, and reads an edited message as it ended up.
TYPING_MARK = '// pandora-dee typing additions'

TYPING_METHODS = r'''
    // pandora-dee typing additions: `until` is when they stop counting as typing, in unix seconds
    fn on_community_typing(&self, chat_id: &str, npub: &str, until: u64) {
        jade_push_event(serde_json::json!({ "type": "typing", "chat_id": chat_id, "npub": npub, "until": until }));
    }

    fn on_dm_typing(&self, chat_id: &str, npub: &str, until: u64) {
        jade_push_event(serde_json::json!({ "type": "typing", "chat_id": chat_id, "npub": npub, "until": until }));
    }

    fn on_message_edited(&self, chat_id: &str, msg: &Message, _at: u64) {
        // a community's edits already come through on_community_update
        if chat_id.starts_with("npub1") {
            jade_push_event(serde_json::json!({ "type": "update", "chat_id": chat_id, "message_id": msg.id, "mine": msg.mine, "edited": true, "content": msg.content }));
        }
    }

'''

# Custom emoji, marked on its own so an agent patched before this gains just these tools when the patch is run again.
EMOJI_MARK = '// pandora-dee emoji additions'

EMOJI_HELPERS = r'''
// pandora-dee emoji additions: equip an emoji pack, and its :codes: show as pictures in what you send.

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct PandoraPackRequest {
    #[schemars(description = "The pack: its naddr1..., or a vectorapp.io/emojis/pack/... link")]
    pub naddr: String,
}

/// The naddr in what was given: people share packs as links.
fn pandora_pack_naddr(given: &str) -> String {
    let given = given.trim();
    let from = given.find("naddr1").map_or(given, |i| &given[i..]);
    from.chars().take_while(char::is_ascii_alphanumeric).collect()
}

'''

EMOJI_TOOLS = r'''
    // === pandora-dee emoji additions ===

    #[tool(description = "Equip an emoji pack by its naddr1... or its link, once: from then on, write its emojis as :code: in what you send. Returns the pack's codes.")]
    async fn subscribe_emoji_pack(&self, Parameters(req): Parameters<PandoraPackRequest>) -> Result<CallToolResult, McpError> {
        match vector_core::emoji_packs::subscribe_pack(&pandora_pack_naddr(&req.naddr)).await {
            Ok(pack) => {
                let codes: Vec<String> = pack.emojis.iter().map(|e| format!(":{}:", e.shortcode)).collect();
                jade_ok(serde_json::json!({ "equipped": pack.title, "codes": codes }).to_string())
            }
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Unequip an emoji pack by its naddr1... or its link.")]
    async fn unsubscribe_emoji_pack(&self, Parameters(req): Parameters<PandoraPackRequest>) -> Result<CallToolResult, McpError> {
        match vector_core::emoji_packs::unsubscribe_pack(&pandora_pack_naddr(&req.naddr)).await {
            Ok(()) => jade_ok("Unequipped.".to_string()),
            Err(e) => jade_err(e),
        }
    }

    #[tool(description = "Every custom emoji you can use now: write :code: in a message. Two packs sharing a name are numbered, :love~1: and :love~2:.")]
    async fn list_emojis(&self) -> Result<CallToolResult, McpError> {
        let codes: Vec<String> = vector_core::emoji_packs::sendable_emojis().iter().map(|e| format!(":{}:", e.code)).collect();
        jade_ok(serde_json::json!(codes).to_string())
    }

    #[tool(description = "Fetch your emoji packs again from the relays: packs equipped from another device, and changes to a pack.")]
    async fn refresh_emoji_packs(&self) -> Result<CallToolResult, McpError> {
        match vector_core::emoji_packs::refresh_subscribed_packs().await {
            Ok(packs) => jade_ok(serde_json::json!(packs.iter().map(|p| p.title.clone()).collect::<Vec<_>>()).to_string()),
            Err(e) => jade_err(e),
        }
    }

'''

def insert_before(text, anchor, block, what):
    i = text.find(anchor)
    if i < 0:
        sys.exit(f'patch failed: could not find {what} ({anchor.strip()[:60]!r}). The vector-agent source changed; send this message to whoever maintains Jade Vault.')
    return text[:i] + block + text[i:]

def insert_after(text, anchor, block, what):
    i = text.find(anchor)
    if i < 0:
        sys.exit(f'patch failed: could not find {what} ({anchor.strip()[:60]!r}).')
    i += len(anchor)
    return text[:i] + block + text[i:]

def main():
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
    tools, handler = root / 'src' / 'tools.rs', root / 'src' / 'handler.rs'
    if not tools.is_file() or not handler.is_file():
        sys.exit(f'{root} does not look like crates/vector-agent (src/tools.rs and src/handler.rs missing)')
    t, h = tools.read_text(encoding='utf-8'), handler.read_text(encoding='utf-8')
    if MARK in t and MARK in h and EMOJI_MARK in t and TYPING_MARK in h:
        print('vector-agent is already patched for Jade.')
        return
    if MARK not in t:
        t = insert_before(t, '/// A Mini App session the agent joined', HELPERS, 'the Mini App session struct')
        t = insert_before(t, '    // === Mini Apps (WebXDC) ===', TOOLS, 'the Mini Apps tool section')
        tools.write_text(t, encoding='utf-8')
    if EMOJI_MARK not in t:
        t = insert_before(t, '/// A Mini App session the agent joined', EMOJI_HELPERS, 'the Mini App session struct')
        t = insert_before(t, '    // === Mini Apps (WebXDC) ===', EMOJI_TOOLS, 'the Mini Apps tool section')
        tools.write_text(t, encoding='utf-8')
    if MARK not in h:
        h = insert_after(h, 'use vector_core::{InboundEventHandler, Message};\n', HANDLER_TOP, 'the handler imports')
        h = insert_after(h, 'impl InboundEventHandler for AgentEventHandler {\n', HANDLER_METHODS, 'the agent event handler')
        # Vector 0.5.2's agent leaves a Community it was kicked from itself: the event goes in front of that
        removed = 'fn on_community_self_removed(&self, community_id: &str) {\n'
        if removed in h:
            h = insert_after(h, removed, REMOVED_PUSH, 'the kicked-from-a-Community handler')
        else:
            h = insert_after(h, 'impl InboundEventHandler for AgentEventHandler {\n', REMOVED_METHOD, 'the agent event handler')
        handler.write_text(h, encoding='utf-8')
    if TYPING_MARK not in h:
        h = insert_after(h, 'impl InboundEventHandler for AgentEventHandler {\n', TYPING_METHODS, 'the agent event handler')
        handler.write_text(h, encoding='utf-8')
    print('Patched vector-agent: send_message, react, send_typing, edit_message, delete_message, hide_community_message, create_channel_with, edit_channel, send_file_bytes, download_attachment, get_new_events, subscribe_emoji_pack, unsubscribe_emoji_pack, list_emojis, refresh_emoji_packs.')

if __name__ == '__main__':
    main()
