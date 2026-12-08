"""Prepare a reviewable public-source directory without Git history."""
from pathlib import Path
import argparse, hashlib, json, re, shutil
from build_oss import ROOT, FILES, read_payload

EXTRA = frozenset(("README.md", ".gitignore", "tools/build_oss.py", "tools/export_public.py"))
SECRET_PATTERNS = re.compile(rb"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,}|xox[baprs]-[A-Za-z0-9-]{20,}")
def export(destination: Path):
    read_payload(ROOT)
    destination=destination.resolve()
    if destination.exists() or destination.is_relative_to(ROOT):
        raise ValueError("choose a new directory outside the repository")
    files={}
    for name in sorted(FILES | EXTRA):
        path=ROOT/name
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(ROOT):
            raise ValueError(f"unsafe source: {name}")
        data=path.read_bytes()
        if name.endswith((".js",".json",".md",".py",".html",".css")) and SECRET_PATTERNS.search(data) and name!="tools/export_public.py":
            raise ValueError(f"possible secret: {name}")
        files[name]=data
    destination.mkdir(parents=True)
    try:
        for name,data in files.items():
            path=destination/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(data)
    except OSError:
        shutil.rmtree(destination,ignore_errors=True)
        raise
    return {name:hashlib.sha256(data).hexdigest() for name,data in files.items()}
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("destination",type=Path)
    args=p.parse_args()
    print(json.dumps(export(args.destination),indent=2))
