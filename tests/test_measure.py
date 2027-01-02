import asyncio
import inspect
import os
import tempfile
import time
import unittest

from metrics import Metrics


class Measure(unittest.TestCase):
    def test_sample_accepts_appid(self):
        # o main.py passa o appid para pedir os quadros do jogo ao gamescope
        self.assertIn("appid", inspect.signature(Metrics.sample).parameters)

    def test_short_capture_runs_without_gamescope(self):
        m = Metrics()
        text = asyncio.run(m.sample(1, lambda: False, 60, appid="123"))
        self.assertIn("Measured over 1 s", text)
        self.assertIn("FPS: not measured", text)  # sem gamescope aqui: motivo, sem número inventado

    def test_average_ignores_instant_frames(self):
        ft = [32.0, 0.5] * 500  # framegen: quadros alternados
        text = Metrics._fps_text((Metrics._rates(ft), ft))
        self.assertIn("avg 62,", text)
        self.assertLess(max(Metrics._rates(ft)), 70)







class GamescopeSource(unittest.TestCase):

    def test_gamescope_fps_text_avg_and_low(self):
        from metrics import _GamescopeFrames
        frames = _GamescopeFrames.__new__(_GamescopeFrames)
        frames.ft = [16.7] * 6000 + [33.3] * 600  # queda real sustentada no fim
        frames.error = ""
        data = frames.data(120, 0)
        text = Metrics._fps_text(data)
        self.assertIn("1% low 30", text)
        self.assertNotIn("frame generation pattern", text)  # já é o final: sem estimativa de base

    def test_gamescope_insufficient_samples_no_number(self):
        from metrics import _GamescopeFrames
        frames = _GamescopeFrames.__new__(_GamescopeFrames)
        frames.ft = [16.7] * 20  # poucos quadros
        self.assertIsNone(frames.data(60, 0))
        frames.ft = [16.7] * 600  # cobre 10 s de uma janela de 60 s
        self.assertIsNone(frames.data(60, 0))

    def test_gamescope_child_without_socket_reports_error(self):
        # sem gamescope neste ambiente: filho sai com ERR, sem travar nem inventar quadro
        import subprocess
        import sys
        out = subprocess.run([sys.executable, "metrics.py", "--gamescope-frames", "123"],
                             capture_output=True, text=True, timeout=15)
        if out.returncode != 0:  # se houver gamescope real, o filho ficaria rodando (timeout acima)
            self.assertIn("ERR", out.stdout)


if __name__ == "__main__":
    unittest.main()


class LowPorTrechos(unittest.TestCase):
    def test_framegen_bimodal_low_perto_da_media(self):
        # caso real: final 60 com ritmo do base ~30 (quadro real + gerado colado)
        ft = [28.0, 5.3] * 9000  # média ~60 fps, intervalo longo ~36 fps isolado
        text = Metrics._fps_text((Metrics._rates(ft), ft))
        self.assertIn("avg 60,", text)
        self.assertIn("1% low 59", text)  # perto da média, não ~34 do ritmo base

    def test_queda_real_low_baixo(self):
        ft = [16.7] * 27000 + [33.3] * 900  # 5 min a 60, trecho final a 30
        text = Metrics._fps_text((Metrics._rates(ft), ft))
        self.assertIn("1% low 30", text)

class BaseEstimada(unittest.TestCase):
    def test_fixed_30_para_60(self):
        ft = [30.0, 3.3] * 900
        self.assertEqual(Metrics._base_estimate(ft), 30)

    def test_partitioned_40_mais_20(self):
        # 40 real + 20 gerados colados = 60 final, nao metade
        ft = []
        for k in range(400):
            ft.append(23.5 if k % 2 == 0 else 25.0)
            if k % 2 == 0:
                ft.append(1.5)
        self.assertEqual(Metrics._base_estimate(ft), 40)

    def test_pacing_uniforme_sem_chute(self):
        self.assertIsNone(Metrics._base_estimate([16.7] * 1800))
        self.assertIsNone(Metrics._base_estimate([25.0] * 1200))
