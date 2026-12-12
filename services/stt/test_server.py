import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock

import av
import numpy as np
from fastapi.testclient import TestClient

from server import app


def sound(seconds=1, silent=False):
    data = BytesIO()
    with av.open(data, mode="w", format="webm") as out:
        track = out.add_stream("libopus", rate=48000)
        track.layout = "mono"
        values = np.sin(np.arange(seconds * 48000) * 0.1) * (0 if silent else 0.1)
        frame = av.AudioFrame.from_ndarray(values.astype("float32")[None, :], format="flt", layout="mono")
        frame.sample_rate = 48000
        for packet in [*track.encode(frame), *track.encode(None)]:
            out.mux(packet)
    return data.getvalue()


class SpeechTest(unittest.TestCase):
    def setUp(self):
        app.state.model = Mock()
        app.state.busy = False
        self.client = TestClient(app)

    def send(self, audio):
        return self.client.post("/transcribe", content=audio, headers={"Content-Type": "audio/webm;codecs=opus"})

    def test_bad_audio(self):
        for body, status in [(b"broken", 415), (sound(1, True), 422), (sound(11), 413), (bytes(2100000), 413)]:
            response = self.send(body)
            self.assertEqual(status, response.status_code)
            self.assertFalse(app.state.busy)
        app.state.model.transcribe.assert_not_called()

    def test_inference(self):
        segment = SimpleNamespace(text=" Кот ищет колокол ", no_speech_prob=0.01)
        app.state.model.transcribe.return_value = ([segment], None)
        self.assertEqual(self.send(sound()).json(), {"text": "Кот ищет колокол"})
        app.state.model.transcribe.side_effect = RuntimeError()
        self.assertEqual(self.send(sound()).status_code, 503)
        self.assertFalse(app.state.busy)


if __name__ == "__main__":
    unittest.main()
