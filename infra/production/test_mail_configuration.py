import contextlib
import importlib.util
import io
from pathlib import Path
import stat
import shutil
import subprocess
import os
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('configure_mail', Path(__file__).with_name('configure-mail.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class MailConfigurationTest(unittest.TestCase):
    def test_compose_preserves_push_and_loads_only_enabled_overlays(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            script = root / 'infra' / 'production' / 'compose.sh'
            script.parent.mkdir(parents=True)
            shutil.copyfile(Path(__file__).with_name('compose.sh'), script)
            (root / '.secrets').mkdir()
            binary = root / 'bin'
            binary.mkdir()
            docker = binary / 'docker'
            docker.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n')
            docker.chmod(0o700)
            environment = dict(os.environ, PATH=str(binary) + os.pathsep + os.environ['PATH'])
            for push in ('true', 'false'):
                for mail in ('true', 'false', None):
                    (root / '.secrets' / 'production.env').write_text('PRODUCTION_PUSH_ENABLED=' + push + '\n' + ('' if mail is None else 'PRODUCTION_MAIL_ENABLED=' + mail + '\n'))
                    result = subprocess.run(['sh', str(script), 'ps'], env=environment, capture_output=True, text=True, check=True)
                    self.assertEqual('compose.production.push.yaml' in result.stdout, push == 'true')
                    self.assertEqual('compose.production.mail.yaml' in result.stdout, mail == 'true')
            (root / '.secrets' / 'production.env').write_text('PRODUCTION_PUSH_ENABLED=true\nPRODUCTION_MAIL_ENABLED=invalid\n')
            result = subprocess.run(['sh', str(script), 'ps'], env=environment, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, '')

    def test_secret_is_literal_and_existing_configuration_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            folder = root / '.secrets'
            folder.mkdir()
            config = folder / 'production.env'
            config.write_text('JWT_SECRET_BASE64=preserved\nPRODUCTION_PUSH_ENABLED=true\n')
            password = "Literal$'\\password"
            output = io.StringIO()
            with patch('builtins.input', side_effect=['VERIFICADO', 'smtp-user', '2099-12-31T00:00:00Z']), patch('getpass.getpass', return_value=password), contextlib.redirect_stdout(output):
                module.configure(root)
            self.assertEqual((folder / 'smtp-password').read_text(), password)
            self.assertNotIn(password, output.getvalue())
            self.assertEqual(stat.S_IMODE(folder.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(config.stat().st_mode), 0o600)
            self.assertIn('PRODUCTION_PUSH_ENABLED=true', config.read_text())
            self.assertIn('PRODUCTION_MAIL_ENABLED=false', config.read_text())
            with patch('builtins.input', side_effect=['VERIFICADO', 'smtp-user', '2099-12-31T00:00:00Z']), patch('getpass.getpass', return_value='replacement'), self.assertRaises(SystemExit):
                module.configure(root)
            self.assertEqual((folder / 'smtp-password').read_text(), password)

if __name__ == '__main__':
    unittest.main()
