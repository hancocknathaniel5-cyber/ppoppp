# PicoCraft HTTPS-only development host - v4.7.1
# Keep win.py, index.html and engine.js in the same folder.
# main_pico.py remains the separate Raspberry Pi Pico firmware.

import base64
import hashlib
import json
import mimetypes
import os
import queue
import secrets
import socket
import ssl
import struct
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

HOST = "0.0.0.0"
PORT = int(os.environ.get("PICOCRAFT_PORT", "8000"))
LOW_RESOURCE_PROFILE = os.environ.get("PICOCRAFT_PROFILE", "").strip().lower() in {"pico", "pico2w", "low-memory"}
if LOW_RESOURCE_PROFILE:
    MAX_CLIENTS = max(2, min(4, int(os.environ.get("PICOCRAFT_MAX_CLIENTS", "4"))))
    MAX_ROOMS = 4
    MAX_WORLD_EDITS = 1200
else:
    MAX_CLIENTS = max(4, min(12, int(os.environ.get("PICOCRAFT_MAX_CLIENTS", "8"))))
    MAX_ROOMS = 12
    MAX_WORLD_EDITS = 5000
ROOM_LIMIT = MAX_CLIENTS
VALID_GAMES = {"parkour", "bedwars", "skyblock", "oneblock", "pvp", "spleef", "hide_seek", "survival", "world"}
ALLOWED_SKINS = {"classic", "forest", "ember", "ocean", "violet", "monochrome"}
MAX_MESSAGE_BYTES = 32768 if LOW_RESOURCE_PROFILE else 131072

clients = {}
rooms = {}
next_id = 1
lock = threading.RLock()


def new_code():
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(100):
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        if code not in rooms:
            return code
    raise RuntimeError("Could not allocate a room code")


def player_avatar(pid):
    info = clients.get(pid)
    if not info:
        return None
    p = info.get("position", {})
    state = info.get("world_state", {})
    return {
        "id": pid,
        "name": info.get("name", "Player"),
        "x": p.get("x", 0.5), "y": p.get("y", 30.0), "z": p.get("z", 0.5),
        "yaw": p.get("yaw", 0.0), "pitch": p.get("pitch", 0.0),
        "health": state.get("health", 20), "hunger": state.get("hunger", 20),
        "dead": state.get("dead", False), "selected": state.get("selected", 0),
        "held": state.get("held", 0), "offhand": state.get("offhand", 0), "skin": info.get("skin", "classic")
    }


def room_players(room):
    return [avatar for pid in list(room["members"]) if (avatar := player_avatar(pid))]


def snapshot(room):
    people = []
    for pid in list(room["members"]):
        p = clients.get(pid)
        if p:
            people.append({"id": pid, "name": p.get("name", "Player"), "skin": p.get("skin", "classic"),
                           "ready": p.get("ready", False), "host": pid == room["host"]})
    return {"t": "room_update", "code": room["code"], "game": room["game"],
            "seed": room.get("seed", "12345"), "mode": room.get("mode", "survival"),
            "world_name": room.get("world_name", "My PicoCraft World"),
            "started": bool(room.get("started")), "players": people,
            "status": "World running" if room["started"] and room["game"] == "world" else ("Match running" if room["started"] else "Waiting for players")}


def world_start_payload(room):
    return {
        "t": "world_start", "code": room["code"], "game": "world",
        "seed": room.get("seed", "12345"),
        "mode": room.get("mode", "survival"),
        "world_name": room.get("world_name", "My PicoCraft World"),
        "time": room.get("world_time", 0.25),
        "players": snapshot(room)["players"],
        "avatars": room_players(room),
        "blocks": [[key, block] for key, block in room.get("blocks", {}).items()]
    }


MAX_OUTBOUND_MESSAGES = 16 if LOW_RESOURCE_PROFILE else 64


def ws_send(sock, obj, send_queue=None):
    try:
        payload = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        n = len(payload)
        if n < 126:
            header = bytes((0x81, n))
        elif n < 65536:
            header = bytes((0x81, 126)) + struct.pack("!H", n)
        else:
            header = bytes((0x81, 127)) + struct.pack("!Q", n)
        packet = header + payload
        if send_queue is not None:
            send_queue.put_nowait(packet)
            return True
        sock.sendall(packet)
        return True
    except (OSError, ValueError, TypeError, queue.Full):
        return False


def websocket_sender(sock, pid, send_queue):
    # A dedicated writer keeps slow socket I/O out of shared room-state locks.
    while True:
        packet = send_queue.get()
        if packet is None:
            return
        try:
            sock.sendall(packet)
        except OSError:
            remove_client(pid)
            return


def broadcast(room, obj, exclude=None):
    dead = []
    for pid in list(room["members"]):
        if pid == exclude:
            continue
        info = clients.get(pid)
        if not info or not ws_send(info["sock"], obj, info.get("send_lock")):
            dead.append(pid)
    for pid in dead:
        remove_client(pid)


def broadcast_player_list(room, force=False):
    # Coalesce frequent player heartbeats into a compact roster broadcast.
    # This reduces O(players^2) websocket traffic when the Windows host uses
    # the expanded eight-player limit.
    now = time.monotonic()
    if not force and now - room.get("last_avatar_broadcast", 0.0) < 0.16:
        return
    room["last_avatar_broadcast"] = now
    broadcast(room, {"t": "player_update", "players": room_players(room)})


def room_update(room):
    broadcast(room, snapshot(room))


def leave_room(pid, notify=True):
    info = clients.get(pid)
    if not info:
        return
    code = info.get("room")
    room = rooms.get(code) if code else None
    if not room:
        info["room"] = None
        return
    if pid in room["members"]:
        room["members"].remove(pid)
    room.get("state", {}).pop(pid, None)
    info["room"] = None
    if not room["members"]:
        rooms.pop(code, None)
        return
    if room["host"] == pid:
        room["host"] = room["members"][0]
    if notify:
        room_update(room)
        if room.get("game") == "world":
            broadcast_player_list(room)


def remove_client(pid):
    with lock:
        info = clients.get(pid)
        if not info:
            return
        code = info.get("room")
        room = rooms.get(code) if code else None
        if room and pid in room["members"]:
            room["members"].remove(pid)
            room.get("state", {}).pop(pid, None)
            if not room["members"]:
                rooms.pop(code, None)
            else:
                if room["host"] == pid:
                    room["host"] = room["members"][0]
                room_update(room)
                if room.get("game") == "world":
                    broadcast_player_list(room)
        clients.pop(pid, None)
    try:
        info["sock"].close()
    except OSError:
        pass


def send_error(info, message):
    ws_send(info["sock"], {"t": "room_error", "message": message}, info.get("send_lock"))


def safe_skin(value):
    value = str(value or "classic").lower()
    return value if value in ALLOWED_SKINS else "classic"


def safe_name(value):
    name = str(value or "Player").replace("<", "").replace(">", "").strip()
    return name[:16] or "Player"


def safe_world_name(value):
    name = str(value or "My PicoCraft World").replace("<", "").replace(">", "").strip()
    return name[:24] or "My PicoCraft World"


def process_message(pid, data):
    if not isinstance(data, dict):
        return
    with lock:
        info = clients.get(pid)
        if not info:
            return
        t = data.get("t", "")

        if t == "hello":
            info["name"] = safe_name(data.get("n"))
            info["skin"] = safe_skin(data.get("skin"))
            ws_send(info["sock"], {"t": "hi", "id": pid, "version": "4.7.1-webgpu-secure", "skin": info["skin"]}, info["send_lock"])
            # A player may change style while already connected. Refresh the
            # roster and avatar state so other clients see the new palette.
            active_room = rooms.get(info.get("room")) if info.get("room") else None
            if active_room:
                room_update(active_room)
                if active_room.get("game") == "world":
                    broadcast_player_list(active_room)
                elif active_room.get("started"):
                    old_state = active_room.get("state", {}).get(pid)
                    if old_state:
                        old_state["name"] = info["name"]
                        old_state["skin"] = info["skin"]
                        broadcast(active_room, {"t": "match_state", "player": old_state})
            return

        if t == "room_create":
            leave_room(pid)
            game = data.get("game")
            if game not in VALID_GAMES:
                send_error(info, "Choose a valid game first.")
                return
            if len(rooms) >= MAX_ROOMS:
                send_error(info, "The server has reached its room limit.")
                return
            code = new_code()
            mode = data.get("mode", "survival")
            if mode not in ("creative", "survival"):
                mode = "survival"
            world_name = safe_world_name(data.get("world_name", "My PicoCraft World"))
            saved_blocks = {}
            if game == "world" and isinstance(data.get("saved_blocks"), list):
                for entry in data.get("saved_blocks", [])[:2500]:
                    if not isinstance(entry, list) or len(entry) != 2:
                        continue
                    try:
                        key = str(entry[0])
                        block = int(entry[1])
                        parts = key.split(",")
                        if len(parts) != 3:
                            continue
                        x, y, z = (int(v) for v in parts)
                        if -10000 <= x <= 10000 and -100 <= y <= 60 and -10000 <= z <= 10000 and 0 <= block <= 130:
                            saved_blocks["%d,%d,%d" % (x, y, z)] = block
                    except (TypeError, ValueError):
                        continue
            room = {"code": code, "game": game, "host": pid, "members": [pid],
                    "started": False, "state": {}, "blocks": saved_blocks, "world_time": 0.25,
                    "last_hit_by": {}, "tagged": set(), "eliminated": set(),
                    "seed": str(data.get("seed", "12345"))[:32],
                    "mode": mode, "world_name": world_name}
            rooms[code] = room
            info["room"] = code
            info["ready"] = game != "world"
            info["name"] = safe_name(data.get("name", info.get("name")))
            info["skin"] = safe_skin(data.get("skin", info.get("skin")))
            ws_send(info["sock"], {"t": "room_created", "code": code, "game": game,
                    "seed": room["seed"], "mode": room["mode"], "world_name": room["world_name"],
                    "started": False,
                    "players": [{"id": pid, "name": info["name"], "skin": info["skin"], "ready": info["ready"], "host": True}],
                    "status": "Waiting for players"}, info["send_lock"])
            return

        if t == "room_join":
            code = str(data.get("code", ""))[:6].upper()
            room = rooms.get(code)
            if not room:
                send_error(info, "That game code was not found.")
                return
            if room["started"] and room.get("game") != "world":
                send_error(info, "That match has already started.")
                return
            if len(room["members"]) >= ROOM_LIMIT:
                send_error(info, "That room is full (maximum %d players)." % ROOM_LIMIT)
                return
            leave_room(pid)
            room["members"].append(pid)
            info["room"] = code
            info["ready"] = bool(room["started"] and room.get("game") == "world")
            info["name"] = safe_name(data.get("name", info.get("name")))
            info["skin"] = safe_skin(data.get("skin", info.get("skin")))
            room_update(room)
            ws_send(info["sock"], snapshot(room), info["send_lock"])
            if room.get("game") == "world":
                if room["started"]:
                    ws_send(info["sock"], world_start_payload(room), info["send_lock"])
                broadcast_player_list(room)
            return

        if t == "room_leave":
            leave_room(pid)
            ws_send(info["sock"], {"t": "world_left"}, info["send_lock"])
            return

        code = info.get("room")
        room = rooms.get(code) if code else None

        if t == "pos3d":
            if not room or room.get("game") != "world":
                return
            now = time.monotonic()
            if now - info.get("last_position", 0) < 0.14:
                return
            info["last_position"] = now
            p = data.get("p", {})
            if not isinstance(p, dict):
                return
            try:
                position = {"x": max(-10000.0, min(10000.0, float(p.get("x", 0)))),
                            "y": max(-128.0, min(512.0, float(p.get("y", 30)))),
                            "z": max(-10000.0, min(10000.0, float(p.get("z", 0)))),
                            "yaw": max(-1000.0, min(1000.0, float(p.get("yaw", 0)))),
                            "pitch": max(-1.6, min(1.6, float(p.get("pitch", 0))))}
                world_state = {
                    "health": max(0, min(20, int(p.get("health", 20)))),
                    "hunger": max(0, min(20, int(p.get("hunger", 20)))),
                    "dead": bool(p.get("dead", False)),
                    "selected": max(0, min(8, int(p.get("selected", 0)))),
                    "held": max(0, min(149, int(p.get("held", 0)))),
                    "offhand": max(0, min(149, int(p.get("offhand", 0))))
                }
            except (TypeError, ValueError):
                return
            info["position"] = position
            info["world_state"] = world_state
            # The room host controls the shared day/night phase. A four-second
            # update is enough to keep clients aligned without flooding the Pico.
            if pid == room.get("host"):
                try:
                    world_time = float(p.get("worldTime", room.get("world_time", 0.25))) % 1.0
                except (TypeError, ValueError):
                    world_time = room.get("world_time", 0.25)
                if now - info.get("last_world_time", 0) >= 4.0:
                    info["last_world_time"] = now
                    room["world_time"] = world_time
                    broadcast(room, {"t": "world_time", "time": world_time}, exclude=pid)
            broadcast_player_list(room)
            return

        if t == "block_set":
            if not room or room.get("game") != "world":
                return
            now = time.monotonic()
            if now - info.get("last_block", 0) < 0.025:
                return
            info["last_block"] = now
            try:
                x, y, z, block = int(data.get("x")), int(data.get("y")), int(data.get("z")), int(data.get("block"))
            except (TypeError, ValueError):
                return
            if not (-10000 <= x <= 10000 and -100 <= y <= 60 and -10000 <= z <= 10000 and 0 <= block <= 130):
                return
            key = "%d,%d,%d" % (x, y, z)
            if key not in room["blocks"] and len(room["blocks"]) >= MAX_WORLD_EDITS:
                send_error(info, "This world's shared edit limit has been reached.")
                return
            room["blocks"][key] = block
            broadcast(room, {"t": "block_set", "id": pid, "x": x, "y": y, "z": z, "block": block})
            return

        if t == "world_hit" and room and room.get("game") == "world" and room.get("started"):
            try:
                target = int(data.get("target"))
            except (TypeError, ValueError):
                return
            if target == pid or target not in room["members"]:
                return
            attacker_pos = info.get("position")
            target_info = clients.get(target, {})
            target_pos = target_info.get("position")
            attacker_state = info.get("world_state", {})
            target_state = target_info.get("world_state", {})
            if not attacker_pos or not target_pos or attacker_state.get("dead") or target_state.get("dead"):
                return
            dx = float(attacker_pos["x"]) - float(target_pos["x"])
            dy = float(attacker_pos["y"]) - float(target_pos["y"])
            dz = float(attacker_pos["z"]) - float(target_pos["z"])
            if dx*dx + dy*dy + dz*dz > 4.9*4.9:
                return
            now = time.monotonic()
            if now - info.get("last_attack", 0) < 0.38:
                return
            info["last_attack"] = now
            weapon = max(0, min(149, int(attacker_state.get("held", 0))))
            damage = {25:4, 26:5, 27:7, 58:3, 59:4, 60:5, 147:9, 148:6}.get(weapon, 1)
            broadcast(room, {"t":"world_hit", "id":pid, "name":safe_name(info.get("name", "Player")), "target":target, "damage":damage})
            return

        if t == "item_drop" and room and room.get("started"):
            drop = data.get("drop")
            if not isinstance(drop, dict): return
            try:
                uid = str(drop.get("uid", ""))[:64]
                item_id = int(drop.get("id")); count = max(1, min(64, int(drop.get("count", 1))))
                x = max(-10000.0, min(10000.0, float(drop.get("x"))))
                y = max(-128.0, min(512.0, float(drop.get("y"))))
                z = max(-10000.0, min(10000.0, float(drop.get("z"))))
            except (TypeError, ValueError): return
            if not uid or not (1 <= item_id <= 130): return
            drops = room.setdefault("drops", {})
            if len(drops) >= 180 or uid in drops: return
            clean = {"uid":uid, "id":item_id, "count":count, "x":x, "y":y, "z":z}
            drops[uid] = clean
            broadcast(room, {"t":"item_drop", "drop":clean}, exclude=pid)
            return

        if t == "item_pickup" and room and room.get("started"):
            uid = str(data.get("uid", ""))[:64]
            drops = room.setdefault("drops", {})
            if not uid or uid not in drops: return
            drop = drops.get(uid)
            if not drop: return
            position = info.get("position") or {}
            dx = float(position.get("x", 99999)) - float(drop.get("x", 0))
            dy = float(position.get("y", 99999)) - float(drop.get("y", 0))
            dz = float(position.get("z", 99999)) - float(drop.get("z", 0))
            if dx*dx + dy*dy + dz*dz > 3.2*3.2:
                ws_send(info["sock"], {"t":"item_pickup_denied", "uid":uid, "reason":"Too far away"}, info.get("send_lock"))
                return
            drops.pop(uid, None)
            broadcast(room, {"t":"item_pickup", "uid":uid, "by":pid})
            return

        # Retain the old minimap pointer packet for the menu's small network board.
        if t == "pos" and room and room.get("game") == "world":
            try:
                info["board"] = {"x": max(0, min(480, int(data.get("x", 0)))),
                                 "y": max(0, min(380, int(data.get("y", 0))))}
            except (TypeError, ValueError):
                return
            return

        if t == "room_ready" and room and not room["started"]:
            info["ready"] = bool(data.get("ready", False))
            room_update(room)
            return

        if t == "room_start" and room:
            if room["host"] != pid:
                send_error(info, "Only the host can start the world.")
                return
            if room["started"]:
                return
            if len(room["members"]) < 2:
                send_error(info, "Invite at least one other player first.")
                return
            if not all(clients.get(member, {}).get("ready", False) for member in room["members"]):
                send_error(info, "Everyone must be ready before the world can start.")
                return
            room["started"] = True
            room["tagged"] = set()
            room["eliminated"] = set()
            room["last_hit_by"] = {}
            if room["game"] == "world":
                broadcast(room, world_start_payload(room))
            else:
                broadcast(room, {"t": "match_start", "code": code, "game": room["game"],
                                 "players": snapshot(room)["players"], "seed": secrets.randbelow(2**31 - 1) + 1})
            return

        if t == "match_state" and room and room["started"]:
            now = time.monotonic()
            if now - info.get("last_state", 0) < 0.12:
                return
            info["last_state"] = now
            p = data.get("p", {})
            if not isinstance(p, dict):
                return
            try:
                state = {
                    "id": pid,
                    "name": safe_name(info.get("name", "Player")),
                    "skin": safe_skin(info.get("skin")),
                    "p": {
                        "x": max(-10000.0, min(10000.0, float(p.get("x", 0)))),
                        "y": max(-128.0, min(512.0, float(p.get("y", 30)))),
                        "z": max(-10000.0, min(10000.0, float(p.get("z", 0)))),
                        "yaw": max(-1000.0, min(1000.0, float(p.get("yaw", 0)))),
                        "pitch": max(-1.6, min(1.6, float(p.get("pitch", 0)))),
                        "health": max(0, min(20, int(p.get("health", 20)))),
                        "hunger": max(0, min(20, int(p.get("hunger", 20)))),
                        "dead": bool(p.get("dead", False)),
                        "selected": max(0, min(8, int(p.get("selected", 0)))),
                        "held": max(0, min(149, int(p.get("held", 0)))),
                        "offhand": max(0, min(149, int(p.get("offhand", 0)))),
                        "team": max(-1, min(1, int(p.get("team", -1))))
                    }
                }
            except (TypeError, ValueError):
                return
            room["state"][pid] = state
            broadcast(room, {"t": "match_state", "player": state})
            return

        if t == "match_event" and room and room["started"]:
            event = str(data.get("event", ""))[:24]
            payload = data.get("data", {})
            try:
                if len(json.dumps(payload, separators=(",", ":")).encode("utf-8")) > 240:
                    return
            except (TypeError, ValueError):
                return

            if event == "player_hit":
                if not isinstance(payload, dict):
                    return
                try:
                    target = int(payload.get("target"))
                except (TypeError, ValueError):
                    return
                if target == pid or target not in room["members"]:
                    return
                attacker_state = room.get("state", {}).get(pid, {}).get("p")
                target_state = room.get("state", {}).get(target, {}).get("p")
                if not attacker_state or not target_state or attacker_state.get("dead") or target_state.get("dead"):
                    return
                # Derive damage from the attacker's latest server-relayed held
                # item, not from client-supplied damage/weapon values.
                weapon = max(0, min(149, int(attacker_state.get("held", 0))))
                weapon_damage = {25: 4, 26: 5, 27: 7, 58: 3, 59: 4, 60: 5, 147: 9, 148: 6}
                damage = weapon_damage.get(weapon, 1)
                dx = float(attacker_state["x"]) - float(target_state["x"])
                dy = float(attacker_state["y"]) - float(target_state["y"])
                dz = float(attacker_state["z"]) - float(target_state["z"])
                if dx * dx + dy * dy + dz * dz > 4.9 * 4.9:
                    return
                game_type = room.get("game")
                attacker_team = int(attacker_state.get("team", -1))
                target_team = int(target_state.get("team", -1))
                if game_type == "bedwars" and attacker_team in (0, 1) and attacker_team == target_team:
                    return
                now = time.monotonic()
                if now - info.get("last_attack", 0) < 0.38:
                    return
                info["last_attack"] = now
                room.setdefault("last_hit_by", {})[target] = {"killer": pid, "time": now}
                broadcast(room, {"t": "match_event", "id": pid, "name": safe_name(info.get("name", "Player")),
                                 "event": "player_hit", "data": {"target": target, "damage": damage, "weapon": weapon}})
                return

            if event == "block_set":
                # Validate minigame edits before relaying them. World edits use
                # the separate block_set packet above; this path covers bridge
                # building, Spleef floor breaks and island edits in matches.
                if room.get("game") not in ("bedwars", "spleef", "skyblock", "oneblock") or not isinstance(payload, dict):
                    return
                try:
                    x, y, z = int(payload.get("x")), int(payload.get("y")), int(payload.get("z"))
                    block = int(payload.get("block"))
                except (TypeError, ValueError):
                    return
                if not (-10000 <= x <= 10000 and -100 <= y <= 60 and -10000 <= z <= 10000 and 0 <= block <= 130):
                    return
                key = "%d,%d,%d" % (x, y, z)
                if key not in room["blocks"] and len(room["blocks"]) >= MAX_WORLD_EDITS:
                    send_error(info, "This match has reached its shared block-edit limit.")
                    return
                room["blocks"][key] = block
                broadcast(room, {"t": "match_event", "id": pid, "event": "block_set",
                                 "data": {"x": x, "y": y, "z": z, "block": block}})
                return

            if event == "arena_eliminated":
                if room.get("game") != "spleef" or not isinstance(payload, dict):
                    return
                player_state = room.get("state", {}).get(pid, {}).get("p")
                if not player_state or float(player_state.get("y", 99)) >= 12.5:
                    return
                eliminated = room.setdefault("eliminated", set())
                if pid in eliminated:
                    return
                eliminated.add(pid)
                broadcast(room, {"t": "match_event", "id": pid, "event": "arena_eliminated",
                                 "data": {"player": pid, "count": len(eliminated)}})
                return

            if event == "player_eliminated":
                if not isinstance(payload, dict):
                    return
                try:
                    target = int(payload.get("target"))
                    killer = int(payload.get("killer"))
                except (TypeError, ValueError):
                    return
                if target != pid or killer not in room["members"] or killer == pid:
                    return
                last_hit = room.get("last_hit_by", {}).get(pid)
                now = time.monotonic()
                if not last_hit or last_hit.get("killer") != killer or now - last_hit.get("time", 0) > 8.0:
                    return
                room["last_hit_by"].pop(pid, None)
                broadcast(room, {"t": "match_event", "id": pid, "event": "player_eliminated",
                                 "data": {"target": pid, "killer": killer}})
                return

            broadcast(room, {"t": "match_event", "id": pid, "event": event, "data": payload})


def recv_exact(sock, count):
    chunks = bytearray()
    while len(chunks) < count:
        part = sock.recv(count - len(chunks))
        if not part:
            return None
        chunks.extend(part)
    return bytes(chunks)


def websocket_loop(sock, pid):
    try:
        while True:
            head = recv_exact(sock, 2)
            if not head:
                break
            b1, b2 = head
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F
            if length == 126:
                raw_len = recv_exact(sock, 2)
                if not raw_len:
                    break
                length = struct.unpack("!H", raw_len)[0]
            elif length == 127:
                raw_len = recv_exact(sock, 8)
                if not raw_len:
                    break
                length = struct.unpack("!Q", raw_len)[0]
            if length > MAX_MESSAGE_BYTES:
                break
            mask = recv_exact(sock, 4) if masked else None
            payload = recv_exact(sock, length)
            if payload is None:
                break
            if mask:
                payload = bytes(byte ^ mask[i % 4] for i, byte in enumerate(payload))
            if opcode == 8:
                break
            if opcode == 9:
                info = clients.get(pid)
                send_queue = info.get("send_lock") if info else None
                frame = bytes((0x8A, len(payload))) + payload
                if send_queue is None:
                    break
                try:
                    send_queue.put_nowait(frame)
                except queue.Full:
                    break
            elif opcode == 1:
                try:
                    process_message(pid, json.loads(payload.decode("utf-8")))
                except (UnicodeDecodeError, json.JSONDecodeError):
                    pass
    except OSError:
        pass
    finally:
        info = clients.get(pid)
        remove_client(pid)
        if info:
            try:
                info["send_lock"].put_nowait(None)
            except queue.Full:
                pass


class PicoCraftHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        print("[HTTP]", fmt % args)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/ws":
            self.close_connection = True
            self.handle_websocket()
            return
        if parsed.path == "/api/status":
            with lock:
                body = json.dumps({"online": True, "players": len(clients), "rooms": len(rooms),
                                   "game": "PicoCraft", "version": "4.7.0-webgpu-preview",
                                   "api_version": 3, "protocol": "picocraft-realtime-3",
                                   "max_players": MAX_CLIENTS, "room_limit": ROOM_LIMIT,
                                   "max_world_edits": MAX_WORLD_EDITS, "max_block_id": 130, "min_world_y": -100, "max_world_y": 60,
                                   "features": ["world_lobbies", "saved_world_snapshots", "match_state",
                                                "shared_blocks", "shared_item_drops", "server_checked_pickups",
                                                "deepslate_blocks", "deep_ore_variants", "procedural_cloud_layer",
                                                "ocean_biomes", "coral_reefs", "seagrass_kelp", "ocean_ruins_shipwrecks", "prismarine_blocks", "villages_professions_trading", "engineering_blocks", "interactive_levers_pistons", "civilization_crafting",
                                                "colored_wool", "bed_hitbox", "player_skins", "offhand_items",
                                                "world_pvp", "all_match_pvp", "bedwars", "pvp", "spleef",
                                                "hide_seek", "villages", "animal_sprites", "hit_confirmation",
                                                "adaptive_brightness", "natural_color_grading"]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(body)
            return
        relative = unquote(parsed.path).lstrip("/") or "index.html"
        relative = os.path.normpath(relative)
        if relative.startswith("..") or os.path.isabs(relative):
            self.send_error(403, "Forbidden")
            return
        root = os.path.abspath(os.path.dirname(__file__))
        filename = os.path.abspath(os.path.join(root, relative))
        if os.path.commonpath([root, filename]) != root or not os.path.isfile(filename):
            self.send_error(404, "File not found")
            return
        content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        if filename.lower().endswith(".js"):
            content_type = "application/javascript"
        try:
            size = os.path.getsize(filename)
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(size))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            with open(filename, "rb") as f:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def handle_websocket(self):
        global next_id
        key = self.headers.get("Sec-WebSocket-Key")
        if not key or self.headers.get("Upgrade", "").lower() != "websocket":
            self.send_error(400, "WebSocket upgrade required")
            return
        with lock:
            if len(clients) >= MAX_CLIENTS:
                self.send_error(503, "Server is full (maximum %d connections)" % MAX_CLIENTS)
                return
            pid = next_id
            next_id += 1
            sock = self.connection
            info = {"sock": sock, "name": "Player", "skin": "classic", "room": None, "ready": False,
                    "position": {"x": 0.5, "y": 30.0, "z": 0.5, "yaw": 0.0, "pitch": 0.0},
                    "world_state": {"health": 20, "hunger": 20, "dead": False, "selected": 0, "held": 0},
                    "last_position": 0.0, "last_world_time": 0.0,
                    "last_block": 0.0, "last_state": 0.0,
                    "send_lock": queue.Queue(maxsize=MAX_OUTBOUND_MESSAGES)}
            clients[pid] = info
        accept = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
        try:
            self.send_response(101, "Switching Protocols")
            self.send_header("Upgrade", "websocket")
            self.send_header("Connection", "Upgrade")
            self.send_header("Sec-WebSocket-Accept", accept)
            self.end_headers()
            self.wfile.flush()
            sender = threading.Thread(target=websocket_sender, args=(sock, pid, info["send_lock"]), daemon=True)
            sender.start()
            ws_send(sock, {"t": "hi", "id": pid}, info["send_lock"])
            print("[WS] Player connected:", pid, self.client_address)
            websocket_loop(sock, pid)
        except (OSError, ConnectionError):
            remove_client(pid)


def configure_tls(server):
    """Require TLS; the host never starts an unencrypted HTTP listener."""
    cert_path = os.environ.get("PICOCRAFT_TLS_CERT", "").strip()
    key_path = os.environ.get("PICOCRAFT_TLS_KEY", "").strip()
    if not cert_path or not key_path:
        raise RuntimeError(
            "HTTPS is mandatory. Set PICOCRAFT_TLS_CERT and PICOCRAFT_TLS_KEY "
            "to a trusted certificate and its matching private key before starting PicoCraft."
        )

    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.options |= getattr(ssl, "OP_NO_COMPRESSION", 0)
    context.load_cert_chain(certfile=cert_path, keyfile=key_path)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    return True


if __name__ == "__main__":
    print("PicoCraft HTTPS-only Host v4.7.1")
    print("Game files folder:", os.path.abspath(os.path.dirname(__file__)))
    server = ThreadingHTTPServer((HOST, PORT), PicoCraftHandler)
    server.daemon_threads = True
    try:
        tls_enabled = configure_tls(server)
        scheme = "https" if tls_enabled else "http"
        print("Open on this PC: %s://127.0.0.1:%d" % (scheme, PORT))
        print("On your home network: %s://<this-PC-local-IP>:%d" % (scheme, PORT))
        print("API status: %s://127.0.0.1:%d/api/status" % (scheme, PORT))
        print("TLS enabled. WebSocket multiplayer uses WSS automatically.")
        print("Maximum connected players:", MAX_CLIENTS)
        print("Resource profile:", "Pico 2 W low-memory" if LOW_RESOURCE_PROFILE else "Windows development")
        print("Set PICOCRAFT_MAX_CLIENTS to adjust the host limit.")
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\nStopping PicoCraft...")
    except (RuntimeError, OSError, ssl.SSLError) as error:
        print("[FATAL] PicoCraft did not start:", error)
        print("No HTTP fallback is available. Configure a trusted TLS certificate and key.")
    finally:
        server.server_close()
