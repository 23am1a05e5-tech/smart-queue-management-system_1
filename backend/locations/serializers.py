from rest_framework import serializers
from locations.models import Area, City, Country, State


class CountrySerializer(serializers.ModelSerializer):
    states_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Country
        fields = ["id", "name", "code", "is_active", "states_count"]


class StateSerializer(serializers.ModelSerializer):
    country_name = serializers.CharField(source="country.name", read_only=True, default="")
    cities_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = State
        fields = ["id", "country", "country_name", "name", "code", "is_active", "cities_count"]


class CitySerializer(serializers.ModelSerializer):
    state_name = serializers.CharField(source="state.name", read_only=True)
    areas_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = City
        fields = ["id", "state", "state_name", "name", "is_active", "areas_count"]


class AreaSerializer(serializers.ModelSerializer):
    city_name = serializers.CharField(source="city.name", read_only=True)
    state_id = serializers.UUIDField(source="city.state_id", read_only=True)
    state_name = serializers.CharField(source="city.state.name", read_only=True)

    class Meta:
        model = Area
        fields = ["id", "city", "city_name", "state_id", "state_name", "name", "postal_code", "is_active"]
