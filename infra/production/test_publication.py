import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('validate_web', Path(__file__).with_name('validate-web.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class PublicationConfigurationTest(unittest.TestCase):
    def test_existing_configuration_keeps_the_default_web_domain(self):
        module.validate({'API_DOMAIN': 'api.trackit.uno', 'CORS_ALLOWED_ORIGINS': 'https://trackit.uno'})

    def test_other_domain_requires_the_corresponding_origin(self):
        module.validate({'API_DOMAIN': 'api.example.org', 'WEB_DOMAIN': 'app.example.org', 'CORS_ALLOWED_ORIGINS': 'https://app.example.org'})
        with self.assertRaises(ValueError):
            module.validate({'API_DOMAIN': 'api.example.org', 'WEB_DOMAIN': 'app.example.org', 'CORS_ALLOWED_ORIGINS': 'http://app.example.org'})

    def test_incoherent_or_injected_domains_cannot_be_published(self):
        for domain in ['https://trackit.uno', 'trackit.uno/path', 'trackit.uno:443', 'trackit.uno\nrespond hacked', 'api.trackit.uno', '']:
            with self.subTest(domain=domain), self.assertRaises(ValueError):
                module.validate({'API_DOMAIN': 'api.trackit.uno', 'WEB_DOMAIN': domain, 'CORS_ALLOWED_ORIGINS': 'https://trackit.uno'})

if __name__ == '__main__':
    unittest.main()
