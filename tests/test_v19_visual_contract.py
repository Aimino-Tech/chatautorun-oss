import sys
import unittest
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from verify_v19_visual_contract import compare

class VisualContractTest(unittest.TestCase):
    def setUp(self):
        self.t={"channel_delta":12,"max_changed_fraction":.01,"max_dimension_delta_px":2}
        self.ref=Image.new("RGB",(100,100),"white")
    def test_exact(self):
        self.assertEqual(compare(self.ref,self.ref,self.t)[0]["status"],"PASS")
    def test_large_difference(self):
        candidate=self.ref.copy()
        candidate.paste((0,0,0),(0,0,11,11))
        result,_=compare(self.ref,candidate,self.t)
        self.assertEqual(result["status"],"FAIL")
        self.assertAlmostEqual(result["changed_fraction"],.0121)
    def test_small_color_noise(self):
        self.assertEqual(compare(self.ref,Image.new("RGB",(100,100),(245,245,245)),self.t)[0]["status"],"PASS")
    def test_no_resize(self):
        result,_=compare(self.ref,Image.new("RGB",(100,103),"white"),self.t)
        self.assertEqual(result["delta_px"],[0,3])
        self.assertEqual(result["status"],"FAIL")
    def test_no_invisible_padding(self):
        result,_=compare(self.ref,Image.new("RGB",(102,100),"white"),self.t)
        self.assertEqual(result["status"],"FAIL")
if __name__=="__main__":unittest.main()
