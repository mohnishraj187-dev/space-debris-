import unittest
from datetime import datetime,timezone
from tools.collect_orbits import merge


def record(day):
    def line(s):
        s=s.ljust(68)
        return s+str(sum(int(c) for c in s if c.isdigit())%10)
    return dict(norad_id='25544',tle1=line('1 25544U 98067A   26%012.8f'%day),tle2=line('2 25544'))


class History(unittest.TestCase):
    now=datetime(2026,4,10,tzinfo=timezone.utc).timestamp()

    def test_merge(self):
        archive=merge({},[record(99),record(99),record(98),record(20)],self.now)
        self.assertEqual(len(archive['25544']),2)
        extra=merge(archive,[record(100)],self.now)
        self.assertEqual(len(extra['25544']),3)
        self.assertEqual(merge(extra,[record(100)],self.now),extra)

    def test_limit(self):
        data=merge({},[record(60+i/2) for i in range(81)],self.now)
        self.assertEqual(len(data['25544']),64)
        self.assertEqual(data['25544'][-1][0],record(100)['tle1'])

    def test_reject_bad_feed(self):
        for changes in [dict(norad_id='1'),dict(tle2='invalid'),dict(tle1=record(98)['tle1'][:-1]+'X')]:
            with self.assertRaises(ValueError):
                merge({},[dict(record(99),**changes)],self.now)
