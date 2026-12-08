"""Trusted image clipboard and page-level drop, including early native event consumption."""
import sys
from browser_image_queue_e2e import run
if __name__=="__main__":
 if not any(x.endswith("-only") for x in sys.argv):sys.argv.append("--native-ingress-only")
 run()
