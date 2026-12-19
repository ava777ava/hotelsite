import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class HomeDeploymentTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "deploy").mkdir()
        for path in ["deploy/home.py", "docker-compose.yml", "deploy/compose.home.yml"]:
            shutil.copy(ROOT / path, self.root / path)

    def run_command(self, *args):
        return subprocess.run(args, cwd=self.root, capture_output=True, text=True,
                              env={"PATH": os.environ["PATH"]})

    def init(self, address):
        return self.run_command(sys.executable, "deploy/home.py", "init", address)

    def test_private_address_and_keys(self):
        env = self.root / ".env"
        for address in ["0.0.0.0/0", "8.8.8.8/24", "192.168.1.0/24", "10.1.2.3/7", "10.0.0.1"]:
            self.assertNotEqual(self.init(address).returncode, 0)
            self.assertFalse(env.exists())
        self.assertEqual(self.init("192.168.1.20/24").returncode, 0)
        self.assertEqual(env.stat().st_mode & 0o777, 0o600)
        original = env.read_bytes()
        self.assertNotEqual(self.init("10.0.0.2/24").returncode, 0)
        self.assertTrue(original == env.read_bytes())

    @unittest.skipUnless(shutil.which("docker"), "Docker Compose required")
    def test_only_gateway_published(self):
        self.assertEqual(self.init("192.168.1.20/24").returncode, 0)
        result = self.run_command("docker", "compose", "-f", "docker-compose.yml",
                                  "-f", "deploy/compose.home.yml", "config", "--format", "json")
        self.assertEqual(result.returncode, 0, result.stderr)
        services = json.loads(result.stdout)["services"]
        self.assertFalse(services["app"].get("ports"))
        self.assertFalse(services["db"].get("ports"))
        port, = services["gateway"]["ports"]
        self.assertEqual((port["host_ip"], str(port["published"])), ("192.168.1.20", "8443"))
        self.assertEqual(services["gateway"]["environment"]["LAN_CIDR"], "192.168.1.0/24")
        self.assertEqual(services["app"]["environment"]["HOME_MODE"], "1")
        self.assertEqual(services["app"]["environment"]["SYNC_ENABLED"], "0")
