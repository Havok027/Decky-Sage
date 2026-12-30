import asyncio
import glob
import os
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


class Metrics:
    """Mede o aparelho por alguns segundos (sysfs) e, se existir, lê o log do MangoHud para o FPS."""

    def __init__(self) -> None:
        self.home = ""
        self._found = False
        self._gpu = ""
        self._hw: Dict[str, List[str]] = {}
        self._bat = ""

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
            out["VRAM used MB"] = vram / 1048576 if vram is not None else None
            gtt = _num(self._gpu + "/mem_info_gtt_used")
            out["GTT used MB"] = gtt / 1048576 if gtt is not None else None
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

    def mango_dirs(self) -> List[str]:
        """Pastas onde o MangoHud grava o log: output_folder dos .conf e das variáveis, e as pastas comuns."""
        h = self.home
        confs = [os.environ.get("MANGOHUD_CONFIGFILE", ""), f"{h}/.config/MangoHud/MangoHud.conf",
                 f"{h}/.var/app/com.valvesoftware.Steam/config/MangoHud/MangoHud.conf"] if h else [os.environ.get("MANGOHUD_CONFIGFILE", "")]
        found: List[str] = []
        opts = [os.environ.get("MANGOHUD_CONFIG", "")]
        for d in glob.glob("/proc/[0-9]*"):  # variáveis do jogo aberto (Opções de inicialização do Steam)
            try:
                with open(d + "/environ", "rb") as fh:
                    for item in fh.read().split(b"\0"):
                        key, _, val = item.decode("utf-8", "ignore").partition("=")
                        if key == "MANGOHUD_CONFIG":
                            opts.append(val)
                        elif key == "MANGOHUD_CONFIGFILE":
                            confs.append(val)
            except OSError:
                continue
        for opt in opts:
            found += [x.partition("=")[2] for x in opt.split(",") if x.strip().startswith("output_folder=")]
        for conf in confs:
            for line in _read(conf).splitlines() if conf else []:
                if line.strip().startswith("output_folder"):
                    found.append(line.partition("=")[2].strip())
        found += ["/tmp/MangoHud"] + ([h, os.path.join(h, "MangoHud")] if h else [])
        dirs: List[str] = []
        for d in found:
            d = os.path.expanduser(d.strip().strip("\"'")) if d.strip() else ""
            if d and d not in dirs and os.path.isdir(d):
                dirs.append(d)
        return dirs

    def _logs(self) -> List[str]:
        return [f for d in self.mango_dirs() for f in glob.glob(os.path.join(d, "*.csv")) if not f.endswith("_summary.csv")]

    def mango_status(self) -> Dict[str, Any]:
        """Há log do MangoHud? Se não, o comando de inicialização que grava um (sem gastar tokens de IA)."""
        files = self._logs()
        folder = self.folder()
        try:
            os.makedirs(folder, exist_ok=True)  # o MangoHud não cria a pasta sozinho
            st = os.stat(self.home) if self.home else None
            if st:  # o Decky roda como root: a pasta precisa ser do usuário, senão o jogo não consegue gravar o log
                os.chown(folder, st.st_uid, st.st_gid)
        except OSError:
            pass
        env = f"MANGOHUD_CONFIG=output_folder={folder},autostart_log=1"
        script = self._script(folder)
        return {"script": script, "found": bool(files), "path": max(files, key=os.path.getmtime) if files else "", "cmd": f"{env} mangohud %command%",
                "env": env, "folder": folder, "launched": self._launched(folder)}

    def _script(self, folder: str) -> str:
        """Wrapper curto (~/.dsmango): comandos de inicialização grandes não precisam carregar o MangoHud inteiro."""
        if not self.home:
            return ""
        path = os.path.join(self.home, ".dsmango")
        body = ("#!/bin/sh\n"
                f'export MANGOHUD_CONFIG="${{MANGOHUD_CONFIG:+$MANGOHUD_CONFIG,}}output_folder={folder},autostart_log=1"\n'
                'exec mangohud "$@"\n')
        # cronômetro na tela: o MangoHud só mostra "exec" com legacy_layout=0, por isso os itens vêm listados
        hud = f",legacy_layout=0,gpu_stats,gpu_temp,cpu_stats,cpu_temp,ram,fps,frametime,custom_text=Sage,exec=cat {self.timer_path()}"
        body = body.replace('autostart_log=1"', f'autostart_log=1{hud}"')
        try:
            if _read(path) != body.strip():
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(body)
            st = os.stat(self.home)
            os.chown(path, st.st_uid, st.st_gid)
            os.chmod(path, 0o755)
            return path
        except OSError:
            return ""

    def timer_path(self) -> str:
        return os.path.join(self.folder(), "sage_timer.txt")

    def set_timer(self, text: str) -> None:
        """Texto lido pelo MangoHud; vazio esconde o cronômetro."""
        try:
            with open(self.timer_path(), "w", encoding="utf-8") as fh:
                fh.write(text)
            os.chmod(self.timer_path(), 0o644)
        except OSError:
            pass

    def _launched(self, folder: str) -> bool:
        """Algum processo foi aberto com o nosso MANGOHUD_CONFIG? (o jogo foi reiniciado com o comando)"""
        mark = f"output_folder={folder}".encode()
        for d in glob.glob("/proc/[0-9]*"):
            try:
                with open(d + "/environ", "rb") as fh:
                    if any(i.startswith(b"MANGOHUD_CONFIG=") and mark in i for i in fh.read().split(b"\0")):
                        return True
            except OSError:
                continue
        return False

    def folder(self) -> str:
        return os.path.join(self.home, "MangoHud") if self.home else "/tmp/MangoHud"

    def active(self) -> bool:
        return self._launched(self.folder())

    def clear_logs(self) -> None:
        """Apaga todos os logs da nossa pasta."""
        for f in glob.glob(os.path.join(self.folder(), "*.csv")):
            try:
                os.remove(f)
            except OSError:
                pass

    def reset_logs(self) -> None:
        """Esvazia o log da sessão (fica só o cabeçalho): o jogo continua gravando e a próxima análise mede só dados novos."""
        for f in glob.glob(os.path.join(self.folder(), "*.csv")):
            try:
                with open(f, "rb") as fh:
                    head = fh.read(8192)
                idx = head.find(b"\nfps,")
                end = head.find(b"\n", idx + 1) + 1 if idx >= 0 else 0
                if end > 0 and not f.endswith("_summary.csv"):
                    os.truncate(f, end)
                else:
                    os.remove(f)
            except OSError:
                pass

    def prune_logs(self) -> None:
        """Apaga os logs antigos da nossa pasta e mantém só o mais recente (o do jogo aberto), para não haver ruído."""
        files = glob.glob(os.path.join(self.folder(), "*.csv"))
        keep = max((f for f in files if not f.endswith("_summary.csv")), key=os.path.getmtime, default="")
        for f in files:
            if f != keep:
                try:
                    os.remove(f)
                except OSError:
                    pass

    def _mango_data(self, since: float, window: float) -> Optional[Tuple[List[float], List[float]]]:
        """(FPS, frametime em ms) por quadro, em ordem, do log mais recente do MangoHud; None sem log."""
        files = [f for f in self._logs() if os.path.getmtime(f) >= since - 2]
        if not files:
            return None
        path = max(files, key=os.path.getmtime)
        try:
            with open(path, "rb") as fh:
                head = fh.read(4096).decode("utf-8", "ignore").splitlines()
                fh.seek(0, os.SEEK_END)
                fh.seek(max(0, fh.tell() - min(60_000_000, max(1_500_000, int(window * 60 * 300)))))
                tail = fh.read().decode("utf-8", "ignore").replace("\x00", "").splitlines()[1:]  # NUL: log esvaziado com o jogo gravando
            header = next(line for line in head if line.startswith("fps,"))
            cols = header.split(",")
            ift, ife, iel = cols.index("frametime"), cols.index("fps"), cols.index("elapsed")
            rows = [r.split(",") for r in tail if r and not r.startswith("fps,") and r.count(",") >= len(cols) - 1 and r.split(",")[iel].replace(".", "", 1).isdigit()]
            end = float(rows[-1][iel])
            rows = [r for r in rows if end - float(r[iel]) <= window * 1e9]
            if len(rows) < 10:
                return None
            ft = [float(r[ift]) for r in rows]
            return self._rates(ft), ft
        except Exception:
            return None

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
    def _fps_text(data: Optional[Tuple[List[float], List[float]]]) -> str:
        if not data:
            return ""
        fps, ft = data
        fts = sorted(ft)
        low = 1000 / fts[min(len(fts) - 1, int(len(fts) * 0.99))]
        low01 = 1000 / fts[min(len(fts) - 1, int(len(fts) * 0.999))]
        third = max(1, len(fps) // 3)
        return (f"FPS (MangoHud log): avg {1000 * len(ft) / sum(ft):.0f}, 1% low {low:.0f}, 0.1% low {low01:.0f}, "
                f"min {min(fps):.0f}, max {max(fps):.0f}; first third avg {sum(fps[:third]) / third:.0f} -> last third "
                f"{sum(fps[-third:]) / third:.0f} ({len(fps)} frames)")

    def _mango(self, since: float, window: float) -> str:
        """FPS e 1% low do log mais recente do MangoHud (só existe se o log estiver ligado)."""
        return self._fps_text(self._mango_data(since, window))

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
        hot = False
        for name in ("CPU temp C", "GPU temp C"):
            v = series.get(name)
            if v and pct(v, lambda x: x >= 90) >= 10:
                hot = True
                problems.append(f"{name}: 90 C or more in {pct(v, lambda x: x >= 90):.0f}% of the measurement (max {max(v):.0f})")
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
        if not problems:
            problems.append("No bottleneck found: temperatures, load and FPS were stable" + ("" if fps else " (FPS not measured)"))
        return ["Findings computed by the plugin (trust these; do not invent other bottlenecks):"] + [f"- {x}" for x in problems + info]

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

    async def sample(self, seconds: int, cancelled: Callable[[], bool], target: int = 0, timer: bool = False) -> Optional[str]:
        """Texto com média/mín/máx de cada métrica, ou None se for cancelado."""
        await asyncio.to_thread(self._discover)
        await asyncio.to_thread(self.prune_logs)
        start = time.time()
        prev = await asyncio.to_thread(_stat)
        series: Dict[str, List[float]] = {}
        for i in range(seconds):
            if timer:
                left = seconds - i
                self.set_timer(f"{left // 60:02d}:{left % 60:02d}")
            await asyncio.sleep(1)
            if cancelled():
                if timer:
                    self.set_timer("")
                return None
            snap = await asyncio.to_thread(self._once, prev)
            prev = await asyncio.to_thread(_stat)
            for key, val in snap.items():
                if val is not None:
                    series.setdefault(key, []).append(val)
        lines = [_summary(k, v) for k, v in series.items()]
        lines.insert(0, f"Measured over {seconds} s ({len(next(iter(series.values()), []))} samples, 1 per second)")
        status = _read(self._bat + "/status") if self._bat else ""
        if status:
            lines.append(f"Battery status: {status}")
        if timer:
            self.set_timer("OK")
        data = await asyncio.to_thread(self._mango_data, start, seconds)
        lines.append(self._fps_text(data) or "FPS: not measured")
        lines += self.findings(series, data, target)
        await asyncio.to_thread(self.reset_logs)  # o log já foi lido: esvazia, e a próxima análise parte do zero
        return "\n".join(lines)
