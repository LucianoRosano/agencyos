#!/usr/bin/env bash
# AGENCYOS · prepara una copia limpia del sistema para instalárselo a otro negocio.
#   infra/scripts/preparar-distribucion.sh <carpeta-destino> [versión]
#
# Sale de `git archive` del commit actual, que respeta .gitattributes: no lleva docs/, tests/, CLAUDE.md,
# la configuración de GitHub ni el historial (donde están tus datos y los de tus clientes). Queda como un
# repositorio git nuevo, con un solo commit y la etiqueta de la versión, listo para subirlo a un repositorio
# PRIVADO de distribución y clonarlo en el servidor del comprador (docs/VENTA.md, «Entregarlo»).
# No sube nada a ningún lado: crear ese repositorio y subirlo lo decidís vos.
set -Eeuo pipefail

main() {
  SCRIPT_NAME=distribucion
  # shellcheck source=infra/scripts/lib.sh
  source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

  local dest="${1:-}"
  [[ -n "$dest" ]] || die "uso: infra/scripts/preparar-distribucion.sh <carpeta-destino> [versión]"
  cd "$REPO_DIR"
  local version="${2:-$(git describe --tags --always)}"
  if [[ -e "$dest" && -n "$(ls -A "$dest" 2>/dev/null)" ]]; then die "la carpeta $dest no está vacía"; fi
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    log "Atención: hay cambios sin commitear; la copia sale del último commit ($(git rev-parse --short HEAD))."
  fi

  mkdir -p "$dest"
  git archive --format=tar HEAD | tar -x -C "$dest"

  # Lo privado no puede estar: si algo de esto aparece, se corta antes de crear el repositorio.
  local p
  for p in docs tests CLAUDE.md .claude .github; do
    [[ ! -e "$dest/$p" ]] || die "$p quedó en la copia: revisá .gitattributes"
  done
  # Textos que no deben viajar (por ejemplo, tu email o el nombre de un cliente), separados por «|».
  if [[ -n "${DIST_NO_INCLUIR:-}" ]]; then
    local found
    found="$(grep -rIl -E -- "$DIST_NO_INCLUIR" "$dest" || true)"
    [[ -z "$found" ]] || die "estos archivos tienen textos que no deben viajar: ${found//$'\n'/, }"
  fi

  (
    cd "$dest"
    git init -q -b main
    git add -A
    git -c user.name="AGENCYOS" -c user.email="distribucion@agencyos.invalid" commit -q -m "AGENCYOS ${version}"
    git tag "$version"
  )
  log "Listo: $dest (versión $version, $(git -C "$dest" ls-files | wc -l | tr -d ' ') archivos, $(du -sh "$dest" | cut -f1))."
  log "Siguiente paso: subilo a un repositorio privado de distribución y clonalo en el servidor del comprador (docs/VENTA.md)."
}

main "$@"
