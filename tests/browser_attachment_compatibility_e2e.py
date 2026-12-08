"""Packaged browser gate for the observed composer and attachment lifecycle."""
import sys
from browser_image_queue_e2e import run
if __name__=="__main__":
 sys.argv.append("--compatibility-only")
 run()
