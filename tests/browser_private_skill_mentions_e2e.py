"""Private plugin-mention DOM schema observed in signed-in ChatGPT."""
import sys
from browser_skill_mentions_e2e import run
if __name__=="__main__":
 sys.argv.append("--private")
 run()
