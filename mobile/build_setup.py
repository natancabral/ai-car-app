#!/usr/bin/env python3
"""
Prepara o projeto iOS do DashMind (Expo) do zero: limpa caches, reinstala
pacotes, regera a pasta ios/ e aplica os ajustes para compilar no Xcode 26.

Uso (dentro de mobile/):
    python3 build_setup.py           # limpeza normal + reinstalação
    python3 build_setup.py --deep    # também limpa o cache global do CocoaPods
    python3 build_setup.py --open    # abre o Xcode no final

Author: Natan Cabral github @natancabral
"""

import glob
import os
import platform
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
IOS_PATH = os.path.join(PROJECT_ROOT, "ios")
PODFILE = os.path.join(IOS_PATH, "Podfile")
WORKSPACE = os.path.join(IOS_PATH, "DashMind.xcworkspace")
DERIVED_DATA = os.path.expanduser("~/Library/Developer/Xcode/DerivedData")

# CocoaPods quebra sem UTF-8; CI=1 deixa o expo prebuild sem perguntas.
ENV = {**os.environ, "LANG": "en_US.UTF-8", "LC_ALL": "en_US.UTF-8", "CI": "1"}

# Patch do expo-modules-jsi (aplicado pelo patch-package no postinstall).
JSI_PATCHED_FILE = os.path.join(
    PROJECT_ROOT,
    "node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift",
)
JSI_PATCH_MARKER = "slotAddress"

# Xcode 26: "explicit modules" do Swift falha ao montar o módulo do ExpoSQLite
# para iPhone físico. Desligamos no Pods e no projeto do app.
PODFILE_MARKER = "# [build_setup.py] SWIFT_ENABLE_EXPLICIT_MODULES"
PODFILE_SNIPPET = f"""
    {PODFILE_MARKER}
    disable_explicit_modules = lambda do |configs|
      configs.each {{ |c| c.build_settings['SWIFT_ENABLE_EXPLICIT_MODULES'] = 'NO' }}
    end
    disable_explicit_modules.call(installer.pods_project.build_configurations)
    installer.pods_project.targets.each {{ |t| disable_explicit_modules.call(t.build_configurations) }}
    installer.aggregate_targets.map(&:user_project).uniq.each do |project|
      disable_explicit_modules.call(project.build_configurations)
      project.targets.each {{ |t| disable_explicit_modules.call(t.build_configurations) }}
      project.save
    end
"""


class Colors:
    HEADER = '\033[95m'
    OKBLUE = '\033[94m'
    OKCYAN = '\033[96m'
    OKGREEN = '\033[92m'
    WARNING = '\033[93m'
    FAIL = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'


def beep(times=1):
    """Toca som de notificação"""
    try:
        for i in range(times):
            if platform.system() == "Darwin":
                os.system("afplay /System/Library/Sounds/Glass.aiff")
            else:
                print("\a", end="", flush=True)
            if i < times - 1:
                time.sleep(0.01)
    except Exception:
        pass


def log(message, color=Colors.OKBLUE):
    timestamp = datetime.now().strftime("%H:%M:%S")
    print(f"{color}[{timestamp}] {message}{Colors.ENDC}", flush=True)


def run_command(cmd, cwd=PROJECT_ROOT, show_output=False):
    """Executa comando. Com show_output=True a saída aparece ao vivo (passos longos)."""
    try:
        if show_output:
            subprocess.run(cmd, shell=True, cwd=cwd, env=ENV, check=True)
            return True, ""
        result = subprocess.run(
            cmd, shell=True, cwd=cwd, env=ENV, check=True, capture_output=True, text=True
        )
        return True, result.stdout
    except subprocess.CalledProcessError as e:
        return False, (e.stderr or "") if not show_output else f"exit code {e.returncode}"


def remove_path(path):
    if os.path.isdir(path) and not os.path.islink(path):
        shutil.rmtree(path, ignore_errors=True)
    elif os.path.exists(path):
        os.remove(path)


def check_project_root():
    """Verifica se o script está na pasta do app Expo"""
    for required in ("package.json", "app.json"):
        if not os.path.exists(os.path.join(PROJECT_ROOT, required)):
            log(f"Erro: {required} não encontrado em {PROJECT_ROOT}", Colors.FAIL)
            return False
    for tool in ("yarn", "npx", "pod", "xcodebuild"):
        if shutil.which(tool) is None:
            log(f"Erro: '{tool}' não está instalado ou não está no PATH", Colors.FAIL)
            return False
    return True


def check_xcode():
    ok, out = run_command("xcodebuild -version")
    version = out.splitlines()[0] if ok and out else "desconhecida"
    log(f"Xcode: {version}", Colors.OKCYAN)


def stop_metro():
    """Para o Metro (porta 8081) para ele não servir cache antigo"""
    ok, pids = run_command("lsof -ti tcp:8081 -sTCP:LISTEN")
    if ok and pids.strip():
        log("Parando o Metro que estava rodando na porta 8081...", Colors.WARNING)
        run_command(f"kill {' '.join(pids.split())}")


def cleanup_root():
    """Limpa e reinstala as dependências JS"""
    log("Limpando node_modules e .expo...", Colors.WARNING)
    for path in ("node_modules", ".expo", "dist"):
        remove_path(os.path.join(PROJECT_ROOT, path))

    log("Limpando watchman e cache do Metro...", Colors.WARNING)
    if shutil.which("watchman"):
        run_command("watchman watch-del-all")
    for path in glob.glob(os.path.join(os.environ.get("TMPDIR", "/tmp"), "metro-*")):
        remove_path(path)

    log("Instalando dependências com yarn...", Colors.OKCYAN)
    ok, output = run_command("yarn install", show_output=True)
    if not ok:
        log(f"Erro ao instalar dependências: {output}", Colors.FAIL)
        return False

    if not os.path.exists(JSI_PATCHED_FILE) or JSI_PATCH_MARKER not in open(JSI_PATCHED_FILE).read():
        log("Erro: o patch do expo-modules-jsi não foi aplicado (veja a pasta patches/)", Colors.FAIL)
        return False
    log("Dependências instaladas e patch do expo-modules-jsi aplicado", Colors.OKGREEN)
    return True


def cleanup_ios(deep=False):
    """Limpa caches do Xcode/CocoaPods e regera a pasta ios/"""
    log("Limpando DerivedData do DashMind...", Colors.WARNING)
    pattern = "*" if deep else "DashMind-*"
    for path in glob.glob(os.path.join(DERIVED_DATA, pattern)):
        remove_path(path)

    if deep:
        log("Limpando cache global do CocoaPods (--deep)...", Colors.WARNING)
        run_command("pod cache clean --all")
        remove_path(os.path.expanduser("~/Library/Caches/CocoaPods"))

    log("Regerando a pasta ios/ (expo prebuild --clean)...", Colors.OKCYAN)
    ok, output = run_command("npx expo prebuild -p ios --clean --no-install", show_output=True)
    if not ok:
        log(f"Erro no expo prebuild: {output}", Colors.FAIL)
        return False

    if not patch_podfile():
        return False

    # Sem internet o Hermes não baixa a versão pronta e tenta compilar do zero (pede cmake).
    for attempt in (1, 2):
        if not check_internet():
            log("Erro: sem acesso ao github.com / repo.reactnative.dev. Confira a internet.", Colors.FAIL)
            return False
        log(f"Instalando pods (tentativa {attempt}/2)...", Colors.OKCYAN)
        ok, output = run_command("pod install", cwd=IOS_PATH, show_output=True)
        if ok:
            break
        log(f"pod install falhou: {output}", Colors.WARNING)
    else:
        log("Erro ao instalar pods", Colors.FAIL)
        return False

    log("Pods instalados com sucesso", Colors.OKGREEN)
    return True


def check_internet():
    for url in ("https://github.com", "https://repo.reactnative.dev/"):
        ok, _ = run_command(f"curl -sSf -o /dev/null --max-time 15 {url}")
        if not ok:
            return False
    return True


def patch_podfile():
    """Desliga SWIFT_ENABLE_EXPLICIT_MODULES no post_install do Podfile"""
    with open(PODFILE) as f:
        content = f.read()
    if PODFILE_MARKER in content:
        log("Podfile já tem o ajuste de explicit modules", Colors.OKGREEN)
        return True

    match = re.search(r"react_native_post_install\([\s\S]*?\n\s*\)\n", content)
    if not match:
        log("Erro: não achei react_native_post_install no Podfile para aplicar o ajuste", Colors.FAIL)
        return False

    content = content[: match.end()] + PODFILE_SNIPPET + content[match.end():]
    with open(PODFILE, "w") as f:
        f.write(content)
    log("Podfile ajustado: SWIFT_ENABLE_EXPLICIT_MODULES = NO", Colors.OKGREEN)
    return True


def main():
    log("Iniciando preparação do projeto DashMind (iOS)", Colors.HEADER)
    log("=" * 60, Colors.HEADER)

    if not check_project_root():
        sys.exit(1)

    deep = "--deep" in sys.argv
    open_xcode = "--open" in sys.argv

    check_xcode()
    stop_metro()

    log("Limpando dependências do projeto...", Colors.HEADER)
    if not cleanup_root():
        beep(3)
        sys.exit(1)

    log("Preparando iOS...", Colors.HEADER)
    if not cleanup_ios(deep=deep):
        log("Erro na preparação iOS", Colors.FAIL)
        beep(3)
        sys.exit(1)

    beep(2)
    log("=" * 60, Colors.HEADER)
    log("Preparação concluída com sucesso!", Colors.OKGREEN)
    log("Próximos passos:", Colors.WARNING)
    log("1. Inicie o Metro: npx expo start --dev-client", Colors.OKCYAN)
    log("2. Abra o Xcode: open ios/DashMind.xcworkspace", Colors.OKCYAN)
    log("3. Escolha o simulador ou o seu iPhone e aperte Run (⌘R)", Colors.OKCYAN)
    log("   iPhone físico: defina o Team em Signing & Capabilities", Colors.OKCYAN)

    if open_xcode:
        run_command(f'open "{WORKSPACE}"')


if __name__ == "__main__":
    beep(1)
    main()
