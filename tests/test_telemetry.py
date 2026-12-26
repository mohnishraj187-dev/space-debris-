import unittest
from unittest.mock import patch
from api import telemetry as t


class Telemetry(unittest.TestCase):
    def test_scales_time_and_identity(self):
        now = 1800000000000
        data = {}
        for ref, num, (field, *_) in t.channels():
            data[ref] = dict(status=200, frames=[dict(schema=dict(name=num+'.'+field),
                data=dict(values=[[now+100,now,now-1,now-2],[100,None,8192,0]]))])
        result = t.decode(data, now)
        self.assertEqual(result['62394']['readings'][0]['value'], 8.192)
        self.assertEqual(result['60237']['readings'][0]['value'], 4)
        self.assertEqual(result['60237']['readings'][0]['received'],now-1)
        self.assertEqual(result['57175']['readings'][2]['value'],6553.6)
        data['S62394_0']['frames'][0]['schema']['name']='57175.psu_battery'
        self.assertEqual(len(t.decode(data,now)['62394']['readings']),3)
        self.assertFalse(t.decode(data, now+32*86400000)['57175']['readings'])

    def test_outage(self):
        with patch.object(t,'_cache',{}), patch.object(t,'query',side_effect=OSError) as fetch:
            self.assertTrue(t.telemetry()['offline'])
            self.assertTrue(t.telemetry()['offline'])
            fetch.assert_called_once()
