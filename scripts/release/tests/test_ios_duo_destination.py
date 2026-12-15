import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('duo_runner', Path(__file__).resolve().parents[1] / 'test-ios-simulator.py')
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class DuoDestinationTests(unittest.TestCase):
    types = [{'name': 'iPhone Duo', 'identifier': 'type.duo'}, {'name': 'iPhone', 'identifier': 'type.other'}]
    duo = {'name': 'Renamed', 'isAvailable': True, 'deviceTypeIdentifier': 'type.duo'}
    other = {'name': 'iPhone Duo', 'isAvailable': True, 'deviceTypeIdentifier': 'type.other'}

    def test_selects_newest_supported_actual_duo(self):
        devices = {'runtime.iOS-27-1': [self.duo], 'runtime.iOS-27-3': [self.other],
                   'runtime.iOS-27-2': [self.other, self.duo], 'runtime.tvOS-28-0': [self.other]}
        self.assertEqual(runner.duo_destination(devices, self.types), ('runtime.iOS-27-2', self.duo))

    def test_hardware_specific_runtime_remains_distinct(self):
        runtime = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4'
        devices = {'runtime.iOS-27-1': [self.duo], 'runtime.iOS-27-2': [self.other], runtime: [self.duo]}
        self.assertEqual(runner.ios_version(runtime), (27, 2))
        self.assertEqual(runner.duo_destination(devices, self.types), (runtime, self.duo))

    def test_no_generic_old_or_unavailable_fallback(self):
        devices = {'runtime.iOS-27-2': [self.other, dict(self.duo, isAvailable=False)], 'runtime.iOS-27-0': [self.duo]}
        with self.assertRaisesRegex(RuntimeError, 'No available iPhone Duo'):
            runner.duo_destination(devices, self.types)

    def test_real_methods_include_both_everyday_regressions(self):
        methods = runner.duo_methods()
        self.assertIn('NativeGlassControlsTests/testChatStatusIsReadOnlyAndClearsWithTheConversation()', methods)
        self.assertIn('NativeGlassControlsTests/testIdentityFitsTwoScaledLinesAndKeepsTheSameButton()', methods)
        self.assertEqual({name.split('/')[0] for name in methods}, set(runner.DUO_SUITES))


if __name__ == '__main__':
    unittest.main()
