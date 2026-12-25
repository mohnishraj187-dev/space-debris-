import unittest
from unittest.mock import patch
from api import orbits


class Catalog(unittest.TestCase):
    def test_expansion_and_fallback(self):
        def feed(query):
            if query == 'GROUP=weather':
                raise OSError()
            return [dict(norad_id=str(i)) for i in range(1,20)]
        with patch.object(orbits,'_cache',dict(at=0)), patch.object(
                orbits,'catalog_rows',return_value=[dict(norad_id='2',event_id='A')]), patch.object(
                orbits,'fetch_feed',side_effect=feed):
            result = orbits.live_orbits()
            self.assertEqual(len(result),11)
            self.assertEqual(result['A']['norad_id'],'2')
            self.assertNotIn('NORAD-2',result)

    def test_mismatch(self):
        self.assertFalse(list(orbits.parse_feed(['1 12345U','2 12346 '])))
