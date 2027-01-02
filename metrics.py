import asyncio
import glob
import math
import os
import re
import shutil
import signal
import socket
import struct
import subprocess
import sys
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

GPU_DIRS = "/sys/class/drm/card[0-9]/device"


def _read(path: str) -> str:
    try:
        with open(path, encoding="utf-8", errors="ignore") as fh:
            return fh.read().strip()
    except OSError:
        return ""


def _num(path: str) -> Optional[float]:
    try:
        return float(_read(path))
    except ValueError:
        return None


def _stat() -> Dict[str, List[int]]:
    """Contadores de CPU por núcleo (/proc/stat)."""
    out: Dict[str, List[int]] = {}
    for line in _read("/proc/stat").splitlines():
        if line.startswith("cpu"):
            name, *vals = line.split()
            out[name] = [int(v) for v in vals[:8]]
    return out


def _usage(a: List[int], b: List[int]) -> float:
    total = sum(b) - sum(a)
    idle = (b[3] + b[4]) - (a[3] + a[4])
    return 100.0 * (total - idle) / total if total > 0 else 0.0


def _summary(name: str, v: List[float]) -> str:
    """avg/min/max; com amostras suficientes, também p95 e a tendência (primeiro vs último terço da medição)."""
    out = f"{name}: avg {sum(v) / len(v):.1f} / min {min(v):.1f} / max {max(v):.1f}"
    if len(v) >= 30:
        s = sorted(v)
        third = len(v) // 3
        out += f" / p95 {s[int(len(s) * 0.95)]:.1f}; trend {sum(v[:third]) / third:.1f} -> {sum(v[-third:]) / third:.1f}"
    return out


def _wl_msg(obj: int, opcode: int, payload: bytes = b"") -> bytes:
    return struct.pack("<IHH", obj, opcode, 8 + len(payload)) + payload


def _wl_str(text: str) -> bytes:
    raw = text.encode() + b"\0"
    return struct.pack("<I", len(raw)) + raw + b"\0" * (-len(raw) % 4)


def _wl_events(sock: socket.socket, buf: bytes, timeout: float) -> Tuple[List[Tuple[int, int, bytes]], bytes]:
    sock.settimeout(timeout)
    try:
        chunk = sock.recv(65536)
    except socket.timeout:
        return [], buf
    if not chunk:
        raise ConnectionError("gamescope closed the connection")
    buf += chunk
    out: List[Tuple[int, int, bytes]] = []
    while len(buf) >= 8:
        obj, opcode, size = struct.unpack_from("<IHH", buf)
        if size < 8 or len(buf) < size:
            break
        out.append((obj, opcode, buf[8:size]))
        buf = buf[size:]
    return out, buf


def _gamescope_child(appid: int) -> int:
    """Filho: imprime o frametime (ns) de cada quadro final do jogo, lido do protocolo de controle
    do gamescope (gamescope_control.request_app_performance_stats, v6+): é o mesmo tempo de quadro
    que o overlay da Steam recebe, depois de mod/FG. Processo separado para não perder quadros com
    o backend ocupado; o pai mata o grupo ao parar. Erro sai como linha "ERR ..." e código != 0."""
    # ids fixos do cliente Wayland: display=1, registry=2, callback de sync=3, gamescope_control=4
    paths = [p for p in sorted(glob.glob("/run/user/*/gamescope-[0-9]*")) if not p.endswith((".lock", "-ei"))]
    last = "no gamescope socket found"
    for path in paths:
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            sock.settimeout(2.0)
            sock.connect(path)
            sock.sendall(_wl_msg(1, 1, struct.pack("<I", 2)) + _wl_msg(1, 0, struct.pack("<I", 3)))
            buf, control, synced = b"", None, False
            deadline = time.monotonic() + 2.0
            while not synced and time.monotonic() < deadline:
                events, buf = _wl_events(sock, buf, 0.5)
                for obj, opcode, data in events:
                    if obj == 2 and opcode == 0 and len(data) >= 8:  # registry.global
                        name, slen = struct.unpack_from("<II", data)
                        iface = data[8:8 + max(0, slen - 1)].decode("utf-8", "ignore")
                        voff = 8 + ((slen + 3) & ~3)
                        if iface == "gamescope_control" and len(data) >= voff + 4:
                            control = (name, struct.unpack_from("<I", data, voff)[0])
                    elif obj == 3:
                        synced = True
            if not control or control[1] < 6:
                last = "gamescope_control v6+ not offered"
                sock.close()
                continue
            name, version = control
            sock.sendall(_wl_msg(2, 0, struct.pack("<I", name) + _wl_str("gamescope_control")
                                 + struct.pack("<II", min(version, 7), 4)))
            # pede o próximo quadro; cada resposta limpa o pedido, então pede de novo na hora
            sock.sendall(_wl_msg(4, 6, struct.pack("<I", appid)))
            asked = time.monotonic()
            while True:
                events, buf = _wl_events(sock, buf, 0.25)
                for obj, opcode, data in events:
                    if obj == 4 and opcode == 3 and len(data) >= 12:  # app_performance_stats
                        answered, lo, hi = struct.unpack_from("<III", data)
                        if answered == appid:
                            print(hi << 32 | lo, flush=True)
                            sock.sendall(_wl_msg(4, 6, struct.pack("<I", appid)))
                            asked = time.monotonic()
                if time.monotonic() - asked > 2.0:  # sem resposta: pede de novo, sem travar
                    sock.sendall(_wl_msg(4, 6, struct.pack("<I", appid)))
                    asked = time.monotonic()
        except (OSError, ConnectionError, struct.error) as err:
            last = str(err) or err.__class__.__name__
            sock.close()
    print(f"ERR {last}", flush=True)
    return 1


class _GamescopeFrames:
    """Coleta os frametimes do filho durante a medição; stop() mata o grupo inteiro, sem órfão."""

    def __init__(self, appid: str, drop: int = 0) -> None:
        self.ft: List[float] = []  # frametime ms por quadro, já sem a janela inicial
        self._drop = drop
        self.error = ""
        self._proc: Optional[subprocess.Popen] = None
        self._thread: Optional[threading.Thread] = None
        self._t0 = time.monotonic()
        if not appid.isdigit() or int(appid) <= 0:
            self.error = "no appid"
            return
        python = shutil.which("python3", path="/usr/bin:/bin") or sys.executable
        try:
            self._proc = subprocess.Popen(
                [python, os.path.abspath(__file__), "--gamescope-frames", appid],
                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                start_new_session=True)
        except OSError as err:
            self.error = str(err)
            return
        self._thread = threading.Thread(target=self._read, daemon=True, name="sage-gamescope")
        self._thread.start()

    def _read(self) -> None:
        proc = self._proc
        if not proc or not proc.stdout:
            return
        try:
            for line in proc.stdout:
                text = line.decode("utf-8", "ignore").strip()
                if text.startswith("ERR"):
                    self.error = text[3:].strip() or "gamescope unavailable"
                elif text.isdigit():
                    ns = int(text)
                    # descarta lixo/pausa absurda e a janela inicial (loading/shader): não inventa quadro
                    if 0 < ns < 5_000_000_000 and time.monotonic() - self._t0 >= self._drop:
                        self.ft.append(ns / 1e6)
        except (OSError, ValueError):
            pass

    def stop(self) -> None:
        proc, self._proc = self._proc, None
        if proc is not None:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except (OSError, ProcessLookupError):
                pass
            try:
                proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except (OSError, ProcessLookupError):
                    pass
                proc.wait(timeout=2.0)
            if proc.stdout:
                proc.stdout.close()
        if self._thread is not None:
            self._thread.join(timeout=1.0)
            self._thread = None

    def data(self, seconds: int, drop: int = 0) -> Optional[Tuple[List[float], List[float]]]:
        """(FPS por trecho, frametime ms) só com amostras suficientes cobrindo a janela; senão None."""
        window_ms = max(1, seconds - drop) * 1000.0
        if len(self.ft) < 30 or sum(self.ft) < window_ms * 0.4:
            return None
        return Metrics._rates(self.ft), self.ft


class Metrics:
    """Mede o aparelho por alguns segundos (sysfs) e o FPS final pelos quadros do gamescope."""

    def __init__(self) -> None:
        self.home = ""
        self._found = False
        self._gpu = ""
        self._hw: Dict[str, List[str]] = {}
        self._bat = ""
        self.live_fps = 0  # FPS final atual durante a medição, para o cronômetro na tela

    def _discover(self) -> None:
        if self._found:
            return
        self._gpu = next((d for d in sorted(glob.glob(GPU_DIRS)) if os.path.exists(d + "/gpu_busy_percent")), "")
        for h in sorted(glob.glob("/sys/class/hwmon/hwmon*")):
            self._hw.setdefault(_read(h + "/name"), []).append(h)
        self._bat = next(iter(sorted(glob.glob("/sys/class/power_supply/BAT*"))), "")
        self._found = True

    def _once(self, prev: Dict[str, List[int]]) -> Dict[str, Optional[float]]:
        out: Dict[str, Optional[float]] = {}
        if self._gpu:
            out["GPU load %"] = _num(self._gpu + "/gpu_busy_percent")
            for line in _read(self._gpu + "/pp_dpm_sclk").splitlines():
                if line.rstrip().endswith("*"):
                    try:
                        out["GPU clock MHz"] = float(line.split(":")[1].strip().lower().split("mhz")[0])
                    except (IndexError, ValueError):
                        pass
            vram = _num(self._gpu + "/mem_info_vram_used")
            vtotal = _num(self._gpu + "/mem_info_vram_total")
            gtt = _num(self._gpu + "/mem_info_gtt_used")
            gtotal = _num(self._gpu + "/mem_info_gtt_total")
            # memória unificada: o dedicado (carveout, ex. 512 MB) é só uma fatia; o resto que a GPU
            # usa mora na compartilhada (GTT). VRAM efetiva = dedicada + compartilhada, como o overlay
            # mostra; sem gtt_total, cai para o comportamento antigo (só dedicado) sem quebrar.
            if gtotal:
                used = (vram or 0) + (gtt or 0)
                total = (vtotal or 0) + gtotal
            else:
                used, total = vram, vtotal
            out["VRAM used MB"] = used / 1048576 if used is not None else None
            out["VRAM total MB"] = total / 1048576 if total else None
            out["VRAM used %"] = 100.0 * used / total if used is not None and total else None
            out["GTT used MB"] = gtt / 1048576 if gtt is not None else None
            out["GTT total MB"] = gtotal / 1048576 if gtotal else None
        for name in ("k10temp", "coretemp", "zenpower"):
            for h in self._hw.get(name, []):
                t = _num(h + "/temp1_input")
                if t is not None:
                    out["CPU temp C"] = t / 1000
        for h in self._hw.get("amdgpu", []):
            t = _num(h + "/temp1_input")
            if t is not None:
                out["GPU temp C"] = t / 1000
            p = _num(h + "/power1_average") or _num(h + "/power1_input")
            if p is not None:
                out["Chip power W"] = p / 1e6
        for hs in self._hw.values():
            for h in hs:
                fan = _num(h + "/fan1_input")
                if fan is not None:
                    out["Fan RPM"] = fan
        now = _stat()
        if prev and "cpu" in now and "cpu" in prev:
            out["CPU load %"] = _usage(prev["cpu"], now["cpu"])
            cores = [_usage(prev[k], now[k]) for k in now if k != "cpu" and k in prev]
            out["Busiest CPU core %"] = max(cores) if cores else None
        freqs = [_num(f) for f in glob.glob("/sys/devices/system/cpu/cpu[0-9]*/cpufreq/scaling_cur_freq")]
        freqs = [f for f in freqs if f]
        out["CPU clock MHz"] = sum(freqs) / len(freqs) / 1000 if freqs else None
        mem = {k: int(v.split()[0]) for k, v in (l.split(":", 1) for l in _read("/proc/meminfo").splitlines() if ":" in l)}
        if "MemTotal" in mem and "MemAvailable" in mem:
            out["RAM used GB"] = (mem["MemTotal"] - mem["MemAvailable"]) / 1048576
        if "SwapTotal" in mem and "SwapFree" in mem:
            out["Swap used GB"] = (mem["SwapTotal"] - mem["SwapFree"]) / 1048576
        if self._bat:
            out["Battery %"] = _num(self._bat + "/capacity")
            pw = _num(self._bat + "/power_now")
            if pw is None:
                cur, volt = _num(self._bat + "/current_now"), _num(self._bat + "/voltage_now")
                pw = cur * volt / 1e6 if cur is not None and volt is not None else None
            out["Battery draw W"] = pw / 1e6 if pw is not None else None
        return out















    @staticmethod
    def _rates(ft: List[float]) -> List[float]:
        """FPS por trecho de ~0,5 s (quadros / tempo). A média do FPS de cada quadro explode com quadros
        quase instantâneos (framegen): 2 quadros de 32 ms e 0,5 ms são ~62 fps, não ~1000."""
        out: List[float] = []
        start, total = 0, 0.0
        for i, value in enumerate(ft):
            total += value
            if total >= 500 or i == len(ft) - 1:
                count = i + 1 - start
                if total < 250 and out:  # resto curto no fim: junta ao trecho anterior
                    out += [out[-1]] * count
                else:
                    out += [1000 * count / total if total > 0 else 0.0] * count
                start, total = i + 1, 0.0
        return out

    @staticmethod
    def _base_estimate(ft: List[float]) -> Optional[int]:
        """Base real estimada pelo padrão de frametime com FG: quadro gerado colado no real cria
        intervalo curto (bem abaixo da mediana); base = quadros finais menos os gerados curtos.
        MAKO gera assíncrono: sem aglomerado curto claro (pacing uniforme), retorna None, sem chute.
        40 real + 20 gerados = 60 final; dividir por 2 só valeria no Fixed 2x."""
        if len(ft) < 60:
            return None
        s = sorted(ft)
        median = s[len(s) // 2]
        if median <= 0:
            return None
        short = sum(1 for x in ft if x < median * 0.35)
        frac = short / len(ft)
        if not 0.15 <= frac <= 0.6:
            return None
        total = sum(ft) / 1000.0
        base = (len(ft) - short) / total if total else 0
        final = len(ft) / total if total else 0
        if base < 15 or base >= final * 0.92:
            return None
        return round(base)

    @staticmethod
    def _fps_text(data: Optional[Tuple[List[float], List[float]]]) -> str:
        if not data:
            return ""
        fps, ft = data
        fts = sorted(ft)
        # 1% low por trechos de ~0,5 s (fps já é a taxa de cada trecho, repetida por quadro):
        # quadro isolado com framegen mede o ritmo do quadro base (~30), não queda sentida.
        rates = sorted(fps)
        low = rates[min(len(rates) - 1, int(len(rates) * 0.01))]
        low01 = rates[min(len(rates) - 1, int(len(rates) * 0.001))]
        third = max(1, len(fps) // 3)
        mean_ft = sum(ft) / len(ft)
        variance = sum((x - mean_ft) ** 2 for x in ft) / len(ft)
        median = fts[len(fts) // 2]
        peaks = sum(1 for x in ft if x > 2 * median and x > 25)
        base = Metrics._base_estimate(ft)
        return (f"FPS (gamescope final displayed frames): avg {1000 * len(ft) / sum(ft):.0f}, 1% low {low:.0f}, 0.1% low {low01:.0f}, "
                + (f"estimated real base ~{base} fps (frametime pattern, estimate only), " if base else "")
                + f"min {min(fps):.0f}, max {max(fps):.0f}; frametime avg {mean_ft:.1f} ms, variance {variance:.1f} ms^2 "
                f"(std {math.sqrt(variance):.1f} ms), stutter peaks {peaks}; first third avg {sum(fps[:third]) / third:.0f} -> last third "
                f"{sum(fps[-third:]) / third:.0f} ({len(fps)} frames)")


    def _power_cap(self) -> float:
        for h in self._hw.get("amdgpu", []):
            cap = _num(h + "/power1_cap")
            if cap:
                return cap / 1e6
        return 0.0

    def findings(self, series: Dict[str, List[float]], data: Optional[Tuple[List[float], List[float]]], target: int = 0) -> List[str]:
        """Achados objetivos (calor, FPS abaixo da meta, engasgos, saturação, limite de energia, memória). A IA só interpreta."""
        def avg(v: List[float]) -> float:
            return sum(v) / len(v) if v else 0.0

        def pct(v: List[float], pred: Callable[[float], bool]) -> float:
            return 100 * sum(1 for x in v if pred(x)) / len(v) if v else 0.0

        problems: List[str] = []
        info: List[str] = []
        hot = False  # >=90 C sustentado: só vira ação se o FPS cair (throttling) ou passar de 95
        crit = False  # >=95 C sustentado: reduzir é necessário
        for name in ("CPU temp C", "GPU temp C"):
            v = series.get(name)
            if not v:
                continue
            over90, over95 = pct(v, lambda x: x >= 90), pct(v, lambda x: x >= 95)
            if over90 >= 10:
                hot = True
            if over95 >= 10:
                crit = True
                problems.append(f"{name}: 95 C or more in {over95:.0f}% of the measurement (max {max(v):.0f}): reduce settings or TDP")
            elif over90 >= 10:
                info.append(f"{name}: 90-94 C sustained (max {max(v):.0f}) is acceptable if FPS is stable; "
                            "lowering a setting or TDP to cool down is optional, not required")
        fps, ft = data if data else ([], [])
        if fps:
            third = max(1, len(fps) // 3)
            first, last, mean = avg(fps[:third]), avg(fps[-third:]), 1000 * len(ft) / sum(ft)
            if target:
                below = pct(fps, lambda x: x < target * 0.9)
                if below >= 20:
                    problems.append(f"FPS below 90% of the {target} fps target in {below:.0f}% of frames (avg {mean:.0f})")
                else:
                    info.append(f"Target {target} fps met (avg {mean:.0f}, below 90% of target in {below:.0f}% of frames)")
            if hot and first > 0 and last < first * 0.9:
                problems.append(f"FPS fell from {first:.0f} to {last:.0f} while hot: likely thermal throttling")
            median = sorted(ft)[len(ft) // 2]
            spikes = sum(1 for x in ft if x > 2 * median and x > 25)
            if len(ft) and spikes / len(ft) >= 0.01:
                problems.append(f"Stutter: {spikes} frametime spikes (over 2x the median, {100 * spikes / len(ft):.1f}% of frames)")
            s = sorted(fps)
            p5, p95 = s[int(len(s) * 0.05)], s[min(len(s) - 1, int(len(s) * 0.95))]
            if mean > 0 and (p95 - p5) / mean > 0.5:
                problems.append(f"FPS varies a lot: 5th percentile {p5:.0f}, avg {mean:.0f}, 95th percentile {p95:.0f}")
        gpu, core = series.get("GPU load %"), series.get("Busiest CPU core %")
        if gpu and avg(gpu) >= 95:
            problems.append(f"GPU saturated (avg load {avg(gpu):.0f}%)")
        if core and avg(core) >= 90 and (not gpu or avg(gpu) < 90):
            problems.append(f"CPU-bound pattern: busiest core avg {avg(core):.0f}% while GPU load is {avg(gpu):.0f}%" if gpu else f"Busiest CPU core avg {avg(core):.0f}%")
        power, cap = series.get("Chip power W"), self._power_cap()
        if power and cap and avg(power) >= cap * 0.95:
            problems.append(f"Chip power avg {avg(power):.1f} W at the {cap:.0f} W limit: power limit reached")
        total = 0.0
        for line in _read("/proc/meminfo").splitlines():
            if line.startswith("MemTotal"):
                total = int(line.split()[1]) / 1048576
        ram, swap = series.get("RAM used GB"), series.get("Swap used GB")
        if ram and total and avg(ram) / total >= 0.9:
            problems.append(f"RAM nearly full: avg {avg(ram):.1f} of {total:.0f} GB")
        if swap and max(swap) >= 0.5:
            problems.append(f"Swap in use (up to {max(swap):.1f} GB)")
        vram_pct = series.get("VRAM used %")
        if vram_pct and (avg(vram_pct) >= 90 or max(vram_pct) >= 97):
            vused, vtot = series.get("VRAM used MB"), series.get("VRAM total MB")
            size = f" ({avg(vused) / 1024:.1f} of {avg(vtot) / 1024:.1f} GB effective, dedicated + shared)" if vused and vtot else ""
            problems.append(f"VRAM nearly full: avg {avg(vram_pct):.0f}% of the total (max {max(vram_pct):.0f}%){size}")
        # gargalo dominante único, na ordem do que mais limita; resume os achados acima, não os contradiz
        dominant = "none found"
        if hot and fps and avg(fps[:max(1, len(fps) // 3)]) > 0 and avg(fps[-max(1, len(fps) // 3):]) < avg(fps[:max(1, len(fps) // 3)]) * 0.9:
            dominant = "thermal (hot and FPS falling: throttling)"
        elif crit:
            dominant = "thermal (95 C or more)"
        elif vram_pct and avg(vram_pct) >= 90:
            dominant = f"VRAM (avg {avg(vram_pct):.0f}% used)"
        elif gpu and avg(gpu) >= 95:
            dominant = f"GPU (avg load {avg(gpu):.0f}%)"
        elif core and avg(core) >= 90 and (not gpu or avg(gpu) < 90):
            dominant = f"CPU (busiest core avg {avg(core):.0f}%)"
        elif power and cap and avg(power) >= cap * 0.95:
            dominant = f"power limit (avg {avg(power):.1f} W at the {cap:.0f} W cap)"
        if not problems:
            problems.append("No bottleneck found: temperatures, load and FPS were stable" + ("" if fps else " (FPS not measured)"))
        return ["Findings computed by the plugin (trust these; do not invent other bottlenecks):",
                f"- Dominant bottleneck: {dominant}"] + [f"- {x}" for x in problems + info]

    def runtime_info(self, appid: str) -> str:
        """Proton em uso pelo jogo aberto, flags de lançamento e versões instaladas."""
        found = []
        for d in glob.glob("/proc/[0-9]*"):
            try:
                with open(d + "/cmdline", "rb") as fh:
                    args = [a.decode("utf-8", "ignore") for a in fh.read().split(b"\0")]
            except OSError:
                continue
            for i, a in enumerate(args[:-1]):
                if a.endswith("/proton") and args[i + 1].startswith(("waitforexitandrun", "run")):
                    found.append((d, a))
                    break
        chosen: Optional[tuple] = None
        env: Dict[str, str] = {}
        for d, path in found:
            try:
                with open(d + "/environ", "rb") as fh:
                    cur = dict(x.decode("utf-8", "ignore").split("=", 1) for x in fh.read().split(b"\0") if b"=" in x)
            except OSError:
                cur = {}
            if appid and appid in (cur.get("SteamAppId"), cur.get("SteamGameId")):
                chosen, env = (d, path), cur
                break
            if chosen is None:
                chosen, env = (d, path), cur
        lines = []
        if chosen:
            pdir = os.path.dirname(chosen[1])
            ver = _read(os.path.join(pdir, "version")).split()
            lines.append(f"Proton in use: {os.path.basename(pdir)}" + (f" (build {ver[-1]})" if ver else ""))
            keep = ("PROTON_", "DXVK_", "VKD3D_", "RADV_", "MESA_", "WINEDLLOVERRIDES", "WINE_", "MANGOHUD", "ENABLE_GAMESCOPE")
            flags = [f"{k}={v[:80]}" for k, v in sorted(env.items()) if k.startswith(keep)][:20]
            lines.append("Launch flags: " + (", ".join(flags) if flags else "none"))
        else:
            lines.append("Proton in use: not detected (native Linux game, or the process was not found)")
        names = set()
        h = self.home
        for base in (f"{h}/.steam/steam/steamapps/common", f"{h}/.local/share/Steam/steamapps/common"):
            names.update(os.path.basename(p) for p in glob.glob(base + "/Proton*"))
        for base in (f"{h}/.steam/steam/compatibilitytools.d", f"{h}/.local/share/Steam/compatibilitytools.d", f"{h}/.steam/root/compatibilitytools.d"):
            names.update(os.path.basename(p) for p in glob.glob(base + "/*") if os.path.isdir(p))
        lines.append("Installed Proton versions: " + (", ".join(sorted(names)) if names else "unknown"))
        screen = self.screen()
        if screen:
            lines.append(f"Screen resolution: {screen}")
        return "\n".join(lines)

    def screen(self, root: str = "/sys/class/drm") -> str:
        """Resolução do painel, sempre em paisagem (o Legion Go reporta em retrato)."""
        found = sorted(glob.glob(root + "/card*-*/modes"), key=lambda p: "eDP" not in p)
        for path in found:
            mode = _read(path).split("\n")[0].split("x")
            if len(mode) == 2 and all(v.rstrip("i").isdigit() for v in mode):
                a, b = (int(v.rstrip("i")) for v in mode)
                return f"{max(a, b)}x{min(a, b)}"
        return ""

    async def sample(self, seconds: int, cancelled: Callable[[], bool], target: int = 0,
                     appid: str = "") -> Optional[str]:
        """Texto com média/mín/máx de cada métrica, ou None se for cancelado. O FPS final vem dos
        quadros do gamescope coletados em paralelo (única fonte, com ou sem mod/FG). Sem amostras
        suficientes: "FPS: not measured" com o motivo, sem inventar número."""
        await asyncio.to_thread(self._discover)
        drop = min(10, seconds // 10) if seconds >= 30 else 0  # janela inicial: loading/shader compile
        prev = await asyncio.to_thread(_stat)
        series: Dict[str, List[float]] = {}
        frames = _GamescopeFrames(str(appid or ""), drop)
        self.live_fps = 0
        prev_frames = 0
        try:
            for _ in range(seconds):
                await asyncio.sleep(1)
                # FPS atual do último segundo (quadros finais novos); cronômetro mostra menor embaixo
                self.live_fps = max(0, len(frames.ft) - prev_frames)
                prev_frames = len(frames.ft)
                if cancelled():
                    return None
                snap = await asyncio.to_thread(self._once, prev)
                prev = await asyncio.to_thread(_stat)
                for key, val in snap.items():
                    if val is not None:
                        series.setdefault(key, []).append(val)
        finally:
            self.live_fps = 0
            await asyncio.to_thread(frames.stop)  # mata o grupo do filho também no cancelamento
        if drop:
            series = {k: v[drop:] for k, v in series.items() if len(v) > drop}
        lines = [_summary(k, v) for k, v in series.items()]
        lines.insert(0, f"Measured over {seconds} s ({len(next(iter(series.values()), []))} samples, 1 per second"
                        + (f", first {drop} s discarded as loading/shader window" if drop else "") + ")")
        status = _read(self._bat + "/status") if self._bat else ""
        if status:
            lines.append(f"Battery status: {status}")
        data = frames.data(seconds, drop)
        if data:
            lines.append(self._fps_text(data))
            lines.append("FPS source: gamescope final displayed frames (the same FPS Steam shows, "
                         "already including any external frame generation): judge the target "
                         "directly, never double it and never judge a minimum base from it")
        else:
            lines.append("FPS: not measured")
            if frames.error:
                lines.append(f"Gamescope frame source unavailable: {frames.error}")
        lines += self.findings(series, data, target)
        return "\n".join(lines)

if __name__ == "__main__" and sys.argv[1:2] == ["--gamescope-frames"]:
    raise SystemExit(_gamescope_child(int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 0))
