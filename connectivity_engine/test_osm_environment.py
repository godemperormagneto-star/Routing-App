#!/usr/bin/env python3
"""
Test script to demonstrate OSM environment classification in action
Tests building density detection and signal adjustment
"""

import json
from osm_environment import (
    get_environment_at_location,
    get_adjusted_network_config,
    get_environment_decay_multiplier,
    get_environment_base_multiplier
)
from signal_model import NETWORK_CONFIG, get_total_signal

# Test coordinates with varying urbanization
TEST_LOCATIONS = [
    {
        "name": "Urban Center (High Density)",
        "lat": 12.97,
        "lon": 77.59,
        "expected": "URBAN"
    },
    {
        "name": "Suburban Area",
        "lat": 12.965,
        "lon": 77.585,
        "expected": "SUBURBAN"
    },
    {
        "name": "Rural Area",
        "lat": 12.95,
        "lon": 77.57,
        "expected": "RURAL"
    }
]


def test_environment_classification():
    """Test OSM environment classification"""
    print("=" * 70)
    print("🌍 OSM ENVIRONMENT CLASSIFICATION TEST")
    print("=" * 70)
    print()

    for location in TEST_LOCATIONS:
        print(f"📍 {location['name']}")
        print(f"   Coordinates: ({location['lat']}, {location['lon']})")
        print()

        # Get environment
        env = get_environment_at_location(location['lat'], location['lon'])

        print(f"   Classification: {env['classification']}")
        print(f"   Building Density: {env['buildingDensity']}")
        print(f"   Building Count (OSM): {env.get('osmCount', 'N/A'):.0f}/km²")
        print(f"   Urban Score: {env['urbanScore']:.2f}")
        print()

        # Get multipliers
        decay_mult = get_environment_decay_multiplier(env)
        base_mult = get_environment_base_multiplier(env)

        print(f"   Signal Adjustments:")
        print(f"   - Decay Multiplier: {decay_mult:.2f} (lower=signal travels farther)")
        print(f"   - Base Multiplier: {base_mult:.2f}")
        print()

        # Show adjusted network config
        adjusted = get_adjusted_network_config(NETWORK_CONFIG, env)

        print(f"   Network Config Adjustments:")
        print(f"   | Network | Original → Adjusted |")
        print(f"   |---------|------------------|")

        for network_type in ["2G", "3G", "4G", "5G"]:
            orig = NETWORK_CONFIG[network_type]
            adj = adjusted[network_type]
            print(f"   | {network_type:7} | {orig['base']:3}→{adj['base']:3} (base), {orig['decay']:4}→{adj['decay']:4} (decay) |")

        print()
        print()


def test_signal_with_environment():
    """Test signal calculation with OSM environment"""
    print("=" * 70)
    print("📡 SIGNAL STRENGTH WITH OSM ENVIRONMENT TEST")
    print("=" * 70)
    print()

    # Create mock towers
    mock_towers = [
        {
            "lat": 12.97,
            "lon": 77.59,
            "type": "4G",
            "isp": "Airtel"
        },
        {
            "lat": 12.96,
            "lon": 77.58,
            "type": "5G",
            "isp": "Jio"
        }
    ]

    test_user_locations = [
        {
            "name": "Urban (Dense buildings)",
            "lat": 12.97,
            "lon": 77.59
        },
        {
            "name": "Suburban (Moderate buildings)",
            "lat": 12.965,
            "lon": 77.585
        },
        {
            "name": "Rural (Few buildings)",
            "lat": 12.95,
            "lon": 77.57
        }
    ]

    for user_loc in test_user_locations:
        print(f"👤 User at {user_loc['name']}")
        print(f"   Position: ({user_loc['lat']}, {user_loc['lon']})")
        print()

        # Test with and without OSM
        signal_with_osm = get_total_signal(
            user_loc['lat'], user_loc['lon'], mock_towers, use_osm=True
        )
        signal_without_osm = get_total_signal(
            user_loc['lat'], user_loc['lon'], mock_towers, use_osm=False
        )

        print(f"   Signal Strength:")
        print(f"   - Without OSM: {signal_without_osm:.2f}")
        print(f"   - With OSM:    {signal_with_osm:.2f}")
        print(f"   - Difference:  {abs(signal_with_osm - signal_without_osm):+.2f}")
        print()


if __name__ == "__main__":
    # Run tests
    test_environment_classification()
    test_signal_with_environment()

    print()
    print("✅ Tests complete!")
    print()
    print("📝 Summary:")
    print("  • OSM data is queried for building density in each area")
    print("  • Urban areas: Higher decay multiplier → signal attenuates faster")
    print("  • Rural areas: Lower decay multiplier → signal travels farther")
    print("  • This makes signal propagation models more realistic and data-driven")
