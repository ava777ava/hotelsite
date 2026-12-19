"""Первый запуск в домашней сети. Python 3.9+, без сторонних библиотек."""
import argparse
import base64
import ipaddress
import os
from pathlib import Path
import secrets
import subprocess

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = ["docker", "compose", "-f", "docker-compose.yml", "-f", "deploy/compose.home.yml"]


def lan(value):
    addr = ipaddress.IPv4Interface(value)
    net = addr.network
    if not any(net.subnet_of(ipaddress.IPv4Network(prefix))
               for prefix in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
        raise ValueError("Укажите частную сеть RFC1918")
    if addr.ip in (net.network_address, net.broadcast_address):
        raise ValueError("Укажите адрес компьютера с маской, например 192.168.1.20/24")
    return addr


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["init", "check", "up", "status", "stop", "cert"])
    parser.add_argument("address", nargs="?", type=lan, help="IP сервера с маской для init")
    args = parser.parse_args()
    if (args.action == "init") != bool(args.address):
        parser.error("Адрес нужен только для init, например init 192.168.1.20/24")
    os.chdir(ROOT)
    os.umask(0o077)
    env = Path(".env")
    if args.action == "init":
        try:
            with env.open("x") as f:
                f.write(f"FLIGEL_LAN_IP={args.address.ip}\nFLIGEL_LAN_CIDR={args.address.network}\n"
                        f"POSTGRES_PASSWORD={secrets.token_hex(24)}\nSECRET_KEY={secrets.token_hex(32)}\n"
                        f"RESIDENT_KEY={base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()}\n")
        except FileExistsError:
            parser.error(".env уже существует. Сохраните ключи и следуйте deploy/HOME.md")
        print("Создан .env. Сохраните зашифрованную копию отдельно от сервера.")
        return
    values = dict(line.split("=", 1) for line in env.read_text().splitlines() if "=" in line)
    try:
        addr = lan(values["FLIGEL_LAN_IP"] + "/" + values["FLIGEL_LAN_CIDR"].split("/")[1])
        if str(addr.network) != values["FLIGEL_LAN_CIDR"]:
            raise ValueError
    except (KeyError, IndexError, ValueError):
        parser.error("Проверьте FLIGEL_LAN_IP и FLIGEL_LAN_CIDR в .env")
    os.environ.update(FLIGEL_LAN_IP=str(addr.ip), FLIGEL_LAN_CIDR=str(addr.network))
    commands = {
        "check": ["config", "--quiet"],
        "up": ["up", "-d", "--build", "--wait", "--wait-timeout", "180"],
        "status": ["ps"],
        "stop": ["stop"],
        "cert": ["cp", "gateway:/data/caddy/pki/authorities/local/root.crt", "./home-root.crt"],
    }
    subprocess.run(COMPOSE + commands[args.action], check=True)
    if args.action == "up":
        print(f"https://{addr.ip}:8443/app/")


if __name__ == "__main__":
    main()
